"""Test server only. Kill its first SUMO child after four unacknowledged steps."""
import runpy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'engines'))
from bridge import Traffic, DT

step = Traffic.step


def crash(self, target, angle):
    if round(self.link.simulation.getTime() * 1e6) - self.epoch == 629 * DT:
        Traffic.step = step
        child = self.link._process
        child.kill()
        print('SUMO exit', child.wait(timeout=5), 'at 629', flush=True)
    step(self, target, angle)


Traffic.step = crash
runpy.run_module('server', run_name='__main__')
