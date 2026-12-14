"""A separate SUMO fixture. Two opposing streams with protected left turns."""
from bridge import Traffic


class Junction(Traffic):
    positions = (4870, 4836, 4900, 4866)

    def network(self, folder):
        (folder / 'nodes.xml').write_text('''<nodes>
          <node id="w" x="0" y="0"/><node id="e" x="10000" y="0"/>
          <node id="j" x="5000" y="0" type="traffic_light"/>
          <node id="n" x="5000" y="5000"/></nodes>''')
        (folder / 'edges.xml').write_text('''<edges>
          <edge id="in" from="w" to="j" speed="14"/>
          <edge id="out" from="j" to="w" speed="14"/>
          <edge id="opposite" from="e" to="j" speed="14"/>
          <edge id="north" from="j" to="n" speed="14"/></edges>''')
        (folder / 'links.xml').write_text('''<connections>
          <connection from="in" to="north" fromLane="0" toLane="0"/>
          <connection from="opposite" to="out" fromLane="0" toLane="0"/>
          </connections>''')
        routes = '<route id="left" edges="in north"/><route id="through" edges="opposite out"/>'
        for i, pos in enumerate(self.positions):
            route = 'left' if i < 2 else 'through'
            routes += (f'<vehicle id="v{i}" type="car" route="{route}" depart="0" '
                       f'departPos="{pos}" departSpeed="8"/>')
        return ['-x', 'links.xml', '--no-turnarounds'], routes

    def signal(self, tick):
        lights = self.link.trafficlight
        lanes = lights.getControlledLanes('j')
        if sorted(lanes) != ['in_0', 'opposite_0']:
            raise RuntimeError(f'Unexpected signals {lanes}')
        phase = {'in_0': 'G' if tick >= 101 else 'r',
                 'opposite_0': 'G' if tick <= 65 else 'y' if tick <= 80 else 'r'}
        lights.setRedYellowGreenState('j', ''.join(phase[lane] for lane in lanes))
        return dict(zip(lanes, lights.getRedYellowGreenState('j')))
