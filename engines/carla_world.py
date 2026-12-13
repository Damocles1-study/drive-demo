"""Optional CARLA 0.9.16 adapter. Only a dedicated, empty local world is supported."""
import math
from queue import Queue, Empty
from contextlib import ExitStack

VERSION = '0.9.16'
SUBSTEP = .05


def straight_spawn(road):
    # Select by road coordinates instead of relying on simulator enumeration order.
    points = sorted(road.generate_waypoints(10.), key=lambda p: (p.road_id, p.lane_id, p.s))
    for wp in points:
        start = wp.transform
        if wp.is_junction or abs(math.sin(math.radians(start.rotation.pitch))) > .01:
            continue
        heading = start.get_forward_vector()
        for distance in range(5, 86, 5):
            options = wp.next(float(distance))
            if len(options) != 1 or options[0].is_junction:
                break
            end = options[0].transform.location
            if math.hypot(end.x-start.location.x-distance*heading.x,
                          end.y-start.location.y-distance*heading.y) > .2 or abs(end.z-start.location.z) > .3:
                break
        else:
            start.location.z += .4
            return start
    raise RuntimeError('CARLA requires an 85 m straight, flat lane')


def verify_tick(previous, frame, snap, measurement):
    if frame != previous + 1 or snap.frame != frame or measurement.frame != frame:
        raise RuntimeError('CARLA frame mismatch')
    if (abs(snap.timestamp.delta_seconds-SUBSTEP) > 1e-6 or
            abs(measurement.timestamp-snap.timestamp.elapsed_seconds) > 1e-4):
        raise RuntimeError('CARLA timestamp mismatch')
    return frame


class World:
    def __init__(self):
        import carla
        self.api = carla
        self.cleanup = ExitStack()
        self.client = carla.Client('127.0.0.1', 2000)
        self.client.set_timeout(5.)
        if self.client.get_server_version() != VERSION or self.client.get_client_version() != VERSION:
            raise RuntimeError('Expected CARLA client and server ' + VERSION)
        self.world = world = self.client.get_world()
        original = world.get_settings()
        if original.synchronous_mode or any(a.type_id.startswith(('vehicle.', 'walker.', 'sensor.'))
                                            for a in world.get_actors()):
            raise RuntimeError('Use a dedicated empty asynchronous CARLA world')
        road = world.get_map()
        spawn = straight_spawn(road)
        self.version = 'CARLA ' + VERSION + ' ' + road.name
        blueprints = world.get_blueprint_library()
        self.samples, self.contacts = Queue(), Queue()
        try:
            settings = world.get_settings()
            settings.synchronous_mode = True
            settings.fixed_delta_seconds = SUBSTEP
            settings.substepping = True
            settings.max_substep_delta_time = .01
            settings.max_substeps = 5
            self.cleanup.callback(world.apply_settings, original)
            world.apply_settings(settings)
            self.vehicle = world.spawn_actor(blueprints.find('vehicle.audi.a2'), spawn)
            self.cleanup.callback(self.vehicle.destroy)
            for kind, channel in [('imu', self.samples), ('collision', self.contacts)]:
                sensor = world.spawn_actor(blueprints.find('sensor.other.' + kind),
                                           carla.Transform(), attach_to=self.vehicle)
                self.cleanup.callback(sensor.destroy)
                sensor.listen(channel.put)
                self.cleanup.callback(sensor.stop)
            self.frame = world.get_snapshot().frame
            self.vehicle.apply_control(carla.VehicleControl(brake=1.))
            for _ in range(20):
                self.advance()
            self.epoch = self.frame
            self.start_time = self.snap.timestamp.elapsed_seconds
        except Exception:
            self.dispose()
            raise

    def advance(self):
        frame = self.world.tick(5.)
        snap = self.world.get_snapshot()
        try:
            imu = self.samples.get(timeout=3.)
        except Empty as exc:
            raise RuntimeError('CARLA IMU missing') from exc
        self.frame = verify_tick(self.frame, frame, snap, imu)
        if not self.contacts.empty():
            raise RuntimeError('CARLA collision')
        self.snap, self.imu = snap, imu
        self.actor = snap.find(self.vehicle.id)
        if self.actor is None:
            raise RuntimeError('CARLA vehicle missing')

    def step(self, target, angle):
        for _ in range(4):
            v = self.actor.get_velocity()
            error = target - math.hypot(v.x, v.y)
            throttle = max(0., min(.45, error * .35))
            brake = 1. if target == 0 else max(0., min(1., -error * .5))
            self.vehicle.apply_control(self.api.VehicleControl(throttle=throttle, brake=brake))
            self.advance()

    def snapshot(self):
        if not self.contacts.empty() or self.world.get_snapshot().frame != self.frame:
            raise RuntimeError('CARLA contact or external tick')
        transform = self.actor.get_transform()
        pos = transform.location
        v = self.actor.get_velocity()
        a, g = self.imu.accelerometer, self.imu.gyroscope
        elapsed = self.snap.timestamp.elapsed_seconds - self.start_time
        time_us = (self.frame - self.epoch) * 50000
        if abs(elapsed - time_us/1e6) > 1e-4:
            raise RuntimeError('CARLA time drift')
        # CARLA X/Y axes are local, positive yaw from X toward Y. Keep the raw pose.
        from bridge import project
        car = project('ego', pos.x, -pos.y, -math.radians(transform.rotation.yaw),
                      math.hypot(v.x, v.y), 0.)
        car['world'] = dict(frame=self.frame, epoch=self.epoch, xyz=[pos.x, pos.y, pos.z],
                            yawDeg=transform.rotation.yaw, imuFrame=self.imu.frame,
                            imu=[a.x, a.y, a.z, g.x, g.y, g.z])
        return time_us, [car]

    def dispose(self):
        self.cleanup.close()
