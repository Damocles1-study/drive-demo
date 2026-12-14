"""Fixed synthetic trials. Only the caller advances the 5 Hz clock."""
import importlib.util
import math
import os
import platform
import subprocess
import tempfile
from pathlib import Path

DT = 200000
SEED = 20261213
LENGTH = 4.6
# East/north native metres, translated to east/south about a local origin.
OX, OY = 37.25, 42.75


def capabilities():
    sumo = all(importlib.util.find_spec(pkg) for pkg in ('sumo', 'traci'))
    client = importlib.util.find_spec('carla') is not None
    return {'python': True, 'sumo': sumo, 'carla': client and os.getenv('DRIVE_CARLA') == '1',
            'carlaClient': client, 'dtUs': DT}


def project(vehicle, east, north, yaw, speed, steer, offset=0):
    # Convert both the sign of yaw and the front-bumper reference point.
    x = east - OX - offset * math.cos(yaw)
    z = OY - north + offset * math.sin(yaw)
    return dict(id=vehicle, x=x, z=z, ang=-yaw, steer=-steer, v=speed,
                native=[east, north, yaw])


class Reference:
    version = platform.python_version()

    def __init__(self):
        self.x, self.y = OX, OY
        self.yaw = self.steer = self.speed = self.time = 0

    def step(self, target, angle):
        # Independent port of the browser rear-axle midpoint quadrature.
        limit = lambda x, amount: max(-amount, min(x, amount))
        steering = limit(self.steer + limit(-angle - self.steer, .09), .52)
        speed = self.speed + max(-4.6, min((target - self.speed) / .2, 1.674)) * .2
        self.x -= 1.42 * math.cos(self.yaw)
        self.y -= 1.42 * math.sin(self.yaw)
        for i in range(10):
            f = (i + .5) / 10
            ds = (self.speed + (speed - self.speed) * f) * .02
            turn = ds * math.tan(self.steer + (steering - self.steer) * f) / 2.84
            self.x += ds * math.cos(self.yaw + turn / 2)
            self.y += ds * math.sin(self.yaw + turn / 2)
            self.yaw += turn
        self.x += 1.42 * math.cos(self.yaw)
        self.y += 1.42 * math.sin(self.yaw)
        self.speed, self.steer = speed, steering
        self.time += DT

    def snapshot(self):
        return self.time, [project('ego', self.x, self.y, self.yaw, self.speed, self.steer)]

    def dispose(self):
        pass


class Traffic:
    """Four vehicles on a single eastbound lane. SUMO owns every vehicle."""
    def network(self, folder):
        (folder / 'nodes.xml').write_text('<nodes><node id="a" x="0" y="0"/>'
                                          '<node id="b" x="5000" y="0"/></nodes>')
        (folder / 'edges.xml').write_text('<edges><edge id="road" from="a" to="b" '
                                          'speed="20" spreadType="center"/></edges>')
        fleet = ''.join(f'<vehicle id="v{i}" type="car" route="r" depart="0" '
                        f'departPos="{180-34*i}" departSpeed="8"/>' for i in range(4))
        return [], '<route id="r" edges="road"/>' + fleet

    def __init__(self):
        import sumo
        import traci
        self.workspace = tempfile.TemporaryDirectory()
        self.link = None
        folder = Path(self.workspace.name)
        binary = Path(sumo.SUMO_HOME) / 'bin'
        try:
            options, routes = self.network(folder)
            subprocess.run([binary / 'netconvert', '-n', 'nodes.xml', '-e', 'edges.xml',
                            '-o', 'net.xml', *options], cwd=folder, check=True, timeout=60)
            (folder / 'fleet.xml').write_text(
                '<routes><vType id="car" sigma="0" speedFactor="1" speedDev="0" '
                'accel="1.674" decel="4.6" length="4.6" tau="1.2"/>'
                + routes + '</routes>')
            cmd = [str(binary / 'sumo'), '-n', str(folder / 'net.xml'), '-r', str(folder / 'fleet.xml'),
                   '--step-length', '0.2', '--seed', str(SEED), '--no-step-log', '--collision.action', 'warn']
            _, self.version = traci.start(cmd, numRetries=5)
            self.link = traci.getConnection('default')
            self.link.simulationStep()  # insert vehicles before session tick zero
            self.epoch = round(self.link.simulation.getTime() * 1e6)
        except Exception:
            self.dispose()
            raise

    def step(self, target, angle):
        self.link.vehicle.setSpeed('v0', target)
        self.link.simulationStep()
        if self.link.simulation.getCollidingVehiclesNumber() or self.link.simulation.getStartingTeleportNumber():
            raise RuntimeError('SUMO collision or teleport')

    def snapshot(self):
        vehicles = self.link.vehicle
        if sorted(vehicles.getIDList()) != ['v0', 'v1', 'v2', 'v3']:
            raise RuntimeError('SUMO fleet mismatch')
        cars = []
        for name in sorted(vehicles.getIDList()):
            yaw = math.radians(90 - vehicles.getAngle(name))
            cars.append(project(name, *vehicles.getPosition(name), yaw,
                                vehicles.getSpeed(name), 0, LENGTH / 2))
        return round(self.link.simulation.getTime() * 1e6) - self.epoch, cars

    def dispose(self):
        link, self.link = self.link, None
        try:
            if link:
                link.close()
        finally:
            self.workspace.cleanup()


class Bridge:
    def __init__(self):
        self.engine = None

    def reset(self, manifest):
        name = manifest['backend']
        if (manifest['dtUs'] != DT or manifest['seed'] != SEED or manifest['scenario'] != 'bench-1'
                or name not in ('python', 'sumo', 'carla') or not capabilities()[name]):
            raise ValueError('Unsupported manifest')
        if self.engine:
            raise ValueError('Dispose current run before reset')
        self.run_id = manifest['runId']
        self.name = name
        self.tick = 0
        from carla_world import World
        self.engine = {'python': Reference, 'sumo': Traffic, 'carla': World}[name]()
        try:
            return self.snapshot()
        except Exception:
            self.dispose()
            raise

    def snapshot(self):
        time_us, cars = self.engine.snapshot()
        if time_us != self.tick * DT:
            raise RuntimeError('Native clock mismatch')
        return dict(runId=self.run_id, backend=self.name, tick=self.tick, simUs=time_us,
                    version=self.engine.version, cars=cars)

    def batch(self, tick, commands):
        if (type(tick) is not int or tick != self.tick + 1 or not isinstance(commands, list)
                or not 1 <= len(commands) <= 25 or tick + len(commands) - 1 > 1000):
            raise ValueError('Invalid batch')
        for command in commands:
            if (not isinstance(command, list) or len(command) != 2 or
                    any(type(value) not in (float, int) for value in command)):
                raise ValueError('Invalid command')
            target, angle = command
            if (not (0 <= target <= 18 and abs(angle) <= .52)
                    or (self.name != 'python' and angle != 0)
                    or (self.name == 'carla' and target > 2)):
                raise ValueError('Command outside fixture')
        try:
            return [self.step(tick + i, command) for i, command in enumerate(commands)]
        except Exception:
            self.dispose()
            raise

    def step(self, tick, command):
        if type(tick) is not int or tick != self.tick + 1 or tick > 1000:
            raise ValueError('Non-sequential tick')
        target, angle = command
        self.engine.step(target, angle)
        self.tick = tick
        return self.snapshot()

    def dispose(self):
        if self.engine:
            engine, self.engine = self.engine, None
            engine.dispose()
