"""Sweep approach headways. Remove observations only from the predictor."""
import hashlib
import json
import math
from itertools import combinations
from pathlib import Path

from bridge import DT, OX, OY, LENGTH, SEED

HEADWAYS = (18, 26, 34, 42, 50, 66, 82, 98, 114)
HORIZONS = (3, 6, 10)
TICKS = 1000


def digest(obj):
    return hashlib.sha256(json.dumps(obj, allow_nan=False).encode()).hexdigest()


def point_to_box(a, b, width):
    """Smallest corner-to-rectangle distance, in b's local coordinates."""
    c, s = math.cos(a[2]), math.sin(a[2])
    u, v = math.cos(b[2]), math.sin(b[2])
    best = math.inf
    for x in (-LENGTH/2, LENGTH/2):
        for z in (-width/2, width/2):
            dx = a[0]-b[0]+x*c-z*s
            dz = a[1]-b[1]+x*s+z*c
            best = min(best, math.hypot(max(0, abs(dx*u+dz*v)-LENGTH/2),
                                        max(0, abs(dz*u-dx*v)-width/2)))
    return best


def record(cls, gap, brake):
    class Stream(cls):
        positions = (4910, 4876, 4900, 4900-gap)
    sim = Stream()
    try:
        cars = sim.link.vehicle
        assert all(cars.getWidth(k) == 1.8 and cars.getLength(k) == LENGTH for k in cars.getIDList())
        frames, entries, exits = [], {}, {}
        last = None
        for tick in range(TICKS+1):
            sim.signal(tick)
            if tick:
                if brake and last is not None:
                    if tick == last+1:
                        cars.setSpeed('v3', 6)
                    if tick == last+11:
                        cars.setSpeed('v3', -1)
                sim.step(12, 0)
            stamp, fleet = sim.snapshot()
            assert stamp == tick*DT
            row = []
            for i, car in enumerate(fleet):
                road = cars.getRoadID(car['id'])
                if road.startswith(':j_'):
                    entries.setdefault(i, tick)
                if road == ('north' if i < 2 else 'out'):
                    exits.setdefault(i, tick)
                row.append([car['x']+OX-5000, car['z']-OY, car['ang'], car['v']])
            if last is None and row[3][0] <= 22:
                last = tick
            frames.append(row)
        assert len(entries) == len(exits) == 4 and last >= 36 and last+10 < 130
        return frames, last, [entries[i] for i in range(4)], [exits[i] for i in range(4)], sim.version
    finally:
        sim.dispose()


def audit(rows, interpolate, overlap):
    pairs = list(combinations(range(4), 2))
    minima, hits = {}, []
    for t in range(1, len(rows)):
        for step in range(1, 11):
            poses = [interpolate(a, b, step/10) for a, b in zip(rows[t-1], rows[t])]
            for i, j in pairs:
                a, b = poses[i], poses[j]
                if overlap(a, b, 1.8):
                    hits.append([t, step, i, j])
                    distance = 0
                elif i < 2 <= j:
                    lower = math.dist(a[:2], b[:2])-math.hypot(LENGTH, 1.8)
                    if (i, j) in minima and lower >= minima[i, j][0]:
                        continue
                    distance = min(point_to_box(a, b, 1.8), point_to_box(b, a, 1.8))
                else:
                    continue
                if i < 2 <= j:
                    minima[i, j] = min(minima.get((i, j), (math.inf,)), (distance, (t-1)*10+step, i, j))
    d, sub, i, j = min(minima.values())
    return dict(clearanceM=round(d, 6), atMs=sub*20, pair=[i, j],
                contactSamples=len(hits), firstContact=hits[0] if hits else None)


def predict(observation, count):
    x, z, angle, speed = observation
    distance = speed*count*DT/1e6
    return (x+distance*math.cos(angle), z+distance*math.sin(angle))


def sweep(cls, interpolate, overlap, reference, collect):
    assert abs(point_to_box([0, 0, 0], [6.6, 0, 0], 1.8)-2) < 1e-9
    a, b = [0, 0, 0], [0, 5.2, math.pi/2]
    assert abs(min(point_to_box(a, b, 1.8), point_to_box(b, a, 1.8))-2) < 1e-9
    cases, clips = [], []
    for brake in (False, True):
        for gap in HEADWAYS:
            rows, last, entries, exits, version = sample = record(cls, gap, brake)
            assert sample == record(cls, gap, brake), (gap, brake)
            if gap == 34 and not brake:
                assert rows == [r[2] for r in reference]
            metrics = audit(rows, interpolate, overlap)
            errors = []
            observation = rows[last][3]
            for n in HORIZONS:
                guess = predict(observation, n)
                truth = rows[last+n][3][:2]
                errors.append(dict(steps=n, holdM=round(math.dist(truth, observation[:2]), 6),
                                   cvM=round(math.dist(truth, guess), 6)))
            stats = dict(gap=gap, brake=brake, last=last, entries=entries, exits=exits,
                         arrivalMs=(entries[3]-entries[2])*200, **metrics, errors=errors)
            print(stats, flush=True)
            cases.append(dict(**stats, sha256=digest(rows)))
            clip = [[[round(x, 3), round(z, 3), round(r, 5), round(v, 3)] for x,z,r,v in frame]
                    for frame in rows[36:131]]
            clips.append(dict(**stats, clip=clip))
    report = dict(version=version, seed=SEED, ticks=TICKS, repeats=2, dtUs=DT, substeps=10,
                  contactSamples=sum(c['contactSamples'] for c in cases),
                  nearest=min(range(len(cases)), key=lambda i: cases[i]['clearanceM']),
                  worstCV=max(range(len(cases)), key=lambda i: cases[i]['errors'][-1]['cvM']),
                  cases=cases)
    assert report['contactSamples'] == 0 and len(cases) == 18
    assert cases[report['worstCV']]['errors'][-1]['cvM'] > 0
    for name, content in [('docs/engine-gaps-38.json',json.dumps(report, indent=2)),
                          ('engine-gaps.js','// Generated by tests/engine_gaps.py\nconst engineGaps = '+
                           json.dumps(clips, separators=(',',':'))+';')]:
        if collect:
            with open(name, 'x') as out:
                out.write(content+'\n')
        else:
            assert Path(name).read_text() == content+'\n', name
