"""Contract doubles only. These checks never supply Stage 7 measurements."""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace as Obj
from unittest.mock import patch, MagicMock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'engines'))
import bridge
from carla_world import World, VERSION


class Contract(unittest.TestCase):
    def setUp(self):
        api = MagicMock()
        client = api.Client.return_value
        client.get_server_version.return_value = client.get_client_version.return_value = VERSION
        self.world = world = client.get_world.return_value
        self.original = Obj(synchronous_mode=False)
        world.get_settings.side_effect = [self.original, Obj()]
        world.get_actors.return_value = []
        self.car, self.imu, self.collision = MagicMock(), MagicMock(), MagicMock()
        world.spawn_actor.side_effect = [self.car, self.imu, self.collision]
        self.frame = 700
        self.bad = 0
        vector = Obj(x=1., y=2., z=3.)
        actor = Obj(get_velocity=lambda: vector,
                    get_transform=lambda: Obj(location=vector, rotation=Obj(yaw=90.)))

        def tick(_):
            self.frame += 1
            self.imu.listen.call_args.args[0](Obj(frame=self.frame+self.bad, timestamp=self.frame*.05,
                                                 accelerometer=vector, gyroscope=vector))
            return self.frame
        world.tick.side_effect = tick
        world.get_snapshot.side_effect = lambda: Obj(frame=self.frame, find=lambda _: actor,
            timestamp=Obj(delta_seconds=.05, elapsed_seconds=self.frame*.05))
        for override in (patch.dict(sys.modules, carla=api), patch('carla_world.straight_spawn')):
            override.start()
            self.addCleanup(override.stop)

    def check_cleanup(self):
        for obj in (self.car, self.imu, self.collision):
            obj.destroy.assert_called_once()
        for obj in (self.imu, self.collision):
            obj.stop.assert_called_once()
        self.world.apply_settings.assert_called_with(self.original)

    def test_clock_and_pose(self):
        engine = World()
        try:
            self.assertEqual(engine.snapshot()[0], 0)
            engine.step(2, 0)
            t, cars = engine.snapshot()
            self.assertEqual(t, 200000)
            self.assertEqual(cars[0]['world']['imuFrame'], 724)
            self.assertAlmostEqual(cars[0]['x'], 1-bridge.OX)
            self.assertAlmostEqual(cars[0]['z'], 2+bridge.OY)
            self.assertEqual(cars[0]['world']['imu'], [1., 2., 3.]*2)
        finally:
            engine.dispose()
        self.check_cleanup()

    def test_failed_setup_restores_world(self):
        self.bad = -1
        with self.assertRaisesRegex(RuntimeError, 'frame mismatch'):
            World()
        self.check_cleanup()

    def test_collision_terminates_batch(self):
        runtime = bridge.Bridge()
        runtime.name, runtime.tick, runtime.run_id = 'carla', 0, 'test'
        runtime.engine = World()
        self.collision.listen.call_args.args[0](Obj())
        with self.assertRaisesRegex(RuntimeError, 'collision'):
            runtime.batch(1, [[2, 0]])
        self.assertIsNone(runtime.engine)
        self.check_cleanup()

    def test_external_tick(self):
        engine = World()
        self.frame += 1
        try:
            with self.assertRaisesRegex(RuntimeError, 'external tick'):
                engine.snapshot()
        finally:
            engine.dispose()

    def test_occupied_world_untouched(self):
        self.world.get_actors.return_value = [Obj(type_id='vehicle.example')]
        with self.assertRaisesRegex(RuntimeError, 'dedicated'):
            World()
        self.world.apply_settings.assert_not_called()
        self.world.spawn_actor.assert_not_called()


if __name__ == '__main__':
    unittest.main()
