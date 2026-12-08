"""Builds tools/v4/data/case.json, the real data of the case study (case.html), from the Crash & Learn repository
(team repository, my part only: experiments/driver1) and from three re-runs made with its unmodified code.

    python tools/v4/crash/make_case.py <crashlearn repo> <re-run dir>

The re-run dir holds what rerun.py and bug.py wrote (same folder):
    dry.npz    rerun.py dry.npz   school     driver1_v2 Melbourne 304              (release 3, dry)
    rain.npz   rerun.py rain.npz  heavy_rain driver1_v2 Melbourne 304              (release 3, heavy rain)
    fixed.npz  rerun.py fixed.npz heavy_rain driver1_v3 Melbourne 304 ens_best3_med (release 6, heavy rain)
    bug.npz    bug.py bug.npz
Each re-run is checked here against the trajectory recorded in the repository: same x, y, speed, bit for bit.
"""
import json, sys
from pathlib import Path
import numpy as np

REPO, RUNS = Path(sys.argv[1]), Path(sys.argv[2])
OUT = Path(__file__).resolve().parents[1] / 'data' / 'case.json'
TRACKS = OUT.parent / 'tracks'   # F1TENTH racetracks geometry: its own files, under its own licence (GPL-3.0)
REPLAYS = REPO / 'experiments' / 'driver1' / 'replays'
SEL = 'BrandsHatch Catalunya Melbourne MexicoCity Montreal MoscowRaceway Sakhir Shanghai Silverstone Sochi Spa YasMarina'.split()
HOLD = 'IMS Nuerburgring SaoPaulo Sepang Spielberg Zandvoort'.split()
IDX = np.array((2, 6, 9, 12, 16, 19, 22, 26, 29, 32, 36, 39, 42, 46, 49, 52, 56, 59, 62, 66, 69, 72, 76, 79, 82, 86, 89, 92, 96, 99))  # driver1_v2/v3
ANG = -178.2 + 3.6 * np.arange(100)                     # ray angle in degrees, positive to the left (checked against the walls)
FRONT = [int(i) for i in IDX if abs(ANG[i]) < 75][::-1]  # the 13 forward rays the model reads, left to right
LIDAR_MAX, DT, SPEED = 15.0, 0.05, 5.0                    # metres, seconds per step, race seconds per screen second
TRACK, SEED = 'Melbourne', 304


def r(v, n=1): return round(float(v), n)


def episodes(campaign, track, run):
    return {e['seed']: e for e in json.loads((REPLAYS / campaign / track / (run + '.json')).read_text(encoding='utf-8'))['episodes']}


def check(npz, campaign, run):
    a, b = np.load(RUNS / npz), np.load(REPLAYS / campaign / TRACK / (run + '.npz'))
    for k in ('x', 'y', 'speed'):
        assert np.array_equal(a['traj_' + k], b['%d/%s' % (SEED, k)], equal_nan=True), (npz, k)
    return a


dry, rain, fixed = check('dry.npz', 'unseen18', 'ens_top5_med'), check('rain.npz', 'rain_heavy_rain', 'ens_top5_med'), check('fixed.npz', 'rain_heavy_rain', 'ens_best3_med')

# ── the track, in an 800 x 420 view: rotated a quarter turn so that its long side lies along the width
c = np.loadtxt(REPO / 'simulation' / 'maps' / TRACK / (TRACK + '_centerline.csv'), delimiter=',')
lap_m = float(np.hypot(*np.diff(np.vstack([c[:, :2], c[:1, :2]]), axis=0).T).sum())
def rot(x, y): return -np.asarray(y), np.asarray(x)           # map (x, y), y up → view (u, v) before the flip: a quarter turn, the crash ends up at the top
u, v = rot(c[:, 0], c[:, 1]); u0, u1, v0, v1 = u.min(), u.max(), v.min(), v.max()
S = min(740 / (u1 - u0), 330 / (v1 - v0)); OX = 400 - S * (u0 + u1) / 2; OY = 55 + S * v1   # top of the track 55 px down: room for the rays at the impact
def view(x, y):
    a, b = rot(x, y); return OX + S * a, OY - S * b
def d_of(xs, ys, close=False):
    X, Y = view(xs, ys)
    return 'M' + ' '.join('%.1f %.1f' % p for p in zip(X, Y)) + ('Z' if close else '')
centre = d_of(c[::3, 0], c[::3, 1], True)
w_mean = float(c[:, 2:].sum(1).mean())


def pace(a, upto):
    """Path of the car and the keyframes that give it its real pace: offset-distance against time."""
    x, y = a['traj_x'][:upto], a['traj_y'][:upto]
    keep = np.r_[0:upto:4, upto - 1]
    X, Y = view(x[keep], y[keep]); seg = np.hypot(np.diff(X), np.diff(Y)); cum = np.r_[0, np.cumsum(seg)]
    stops = [(100.0 * i / (upto - 1), 100.0 * cum[k] / cum[-1]) for k, i in enumerate(keep) if k % 5 == 0 or k == len(keep) - 1]
    return {'d': 'M' + ' '.join('%.1f %.1f' % p for p in zip(X, Y)), 'seconds': r((upto - 1) * DT / SPEED, 2),
            'race_s': r((upto - 1) * DT), 'stops': [[r(t, 2), r(o, 2)] for t, o in stops]}


lap_end = lambda a: int(np.argmax(a['traj_distance'] >= lap_m))
hit = rain['traj_wall_hit'] > 0; dist = rain['traj_distance']
s0 = int(np.argmax(dist >= dist.max() - 0.5)); crash = next(k for k in range(s0 - 40, s0 + 10) if hit[k] and not hit[k - 1])
look = crash - 1                                                   # the last step before the impact
cx, cy = view(rain['traj_x'][crash], rain['traj_y'][crash])


def median3(row): return np.median(np.stack((np.roll(row, 1), row, np.roll(row, -1))), axis=0)  # driver1_v3, features
def near(a, metres): return int(np.argmin(np.abs(a['traj_distance'][:lap_end(a)] - metres)))
def bars(row): return [r((min(row[i], LIDAR_MAX) / LIDAR_MAX) ** .5, 3) for i in FRONT]  # bar height: square root of the distance, so that walls 1 to 3 m away stay readable
def series(a, upto, filt=False, every=20):
    steps = list(range(0, upto, every)) + [upto - 1]
    return [[r(100.0 * s / (upto - 1), 2), bars(median3(a['scan'][s]) if filt else a['scan'][s])] for s in steps]


rain_end = crash + 1                                   # the impact; after it the car bounces backwards
lies = [k for k, i in enumerate(FRONT) if rain['scan'][look][i] >= LIDAR_MAX - 1e-3 and rain['clean'][look][i] < 5]
dry_at, fixed_at = near(dry, dist[crash]), near(fixed, dist[crash])
race = {
    'track': {'name': TRACK, 'file': 'melbourne.svg', 'road_px': r(w_mean * S, 2), 'lap_m': r(lap_m), 'width_m': r(w_mean, 2), 'px_per_m': r(S, 3),
              'start': [r(p) for p in view(c[0, 0], c[0, 1])], 'start_dir': r(np.degrees(np.arctan2(*(np.array(view(c[3, 0], c[3, 1]))[::-1] - np.array(view(c[0, 0], c[0, 1]))[::-1]))), 1)},
    'seed': SEED,
    'dry': dict(pace(dry, lap_end(dry)), bars=series(dry, lap_end(dry)), rest=bars(dry['scan'][dry_at]), finished=True, laps_s=r(len(dry['traj_x']) * DT)),
    'rain': dict(pace(rain, rain_end), bars=series(rain, look + 1, every=20), rest=bars(rain['scan'][look]), truth=bars(rain['clean'][look]),
                 crash={'step': crash, 'xy': [r(cx), r(cy)], 'speed': r(np.nanmax(rain['traj_speed'][crash - 5:crash]), 1), 'race_s': r(crash * DT),
                        'at_m': r(dist[crash]), 'lies': lies, 'lie_ang': [r(ANG[FRONT[k]]) for k in lies],
                        'lie_truth_m': [r(rain['clean'][look][FRONT[k]], 2) for k in lies],
                        'rays': [[r(ANG[i]), r(min(rain['scan'][look][i], LIDAR_MAX), 2), r(rain['clean'][look][i], 2)] for i in FRONT],
                        'heading': r(np.degrees(rain['traj_yaw'][look]), 1)}),
    'fixed': dict(pace(fixed, lap_end(fixed)), bars=series(fixed, lap_end(fixed), filt=True), rest=bars(median3(rain['scan'][look])), finished=True,
                  laps_s=r(len(fixed['traj_x']) * DT)),
    'angles': [r(ANG[i]) for i in FRONT],
}
assert lies, 'no lying ray before the crash'

# ── every race: 12 selection tracks x seeds 300-309 per weather (release 3), and the final test (release 6)
def grid(campaign, run, tracks, seeds):
    rows = []
    for t in tracks:
        e = episodes(campaign, t, run); rows.append([t, ''.join('1' if e[s]['outcome'] == 'finished' else '0' for s in seeds)])
    return rows
grids = {
    'before': [[w, grid(c_, 'ens_top5_med', SEL, range(300, 310))] for w, c_ in (('dry', 'unseen18'), ('light', 'rain_light_rain'), ('heavy', 'rain_heavy_rain'))],
    'after_same': [[w, grid(c_, 'ens_best3_med', SEL, range(300, 310))] for w, c_ in (('dry', 'unseen18'), ('light', 'rain_light_rain'), ('heavy', 'rain_heavy_rain'))],
    'final': [[w, grid(c_, 'ens_best3_med', HOLD, range(400, 430))] for w, c_ in (('dry', 'final_school'), ('light', 'final_light_rain'), ('heavy', 'final_heavy_rain'))],
}
for g in grids.values():
    for w, rows in g: g_n = sum(s.count('1') for _, s in rows)

# ── the reset(seed) bug: Montreal, same seed, alone then after Spa (bug.py, model tracks6_b_sac_s1_600k)
b = np.load(RUNS / 'bug.npz'); m = np.loadtxt(REPO / 'simulation' / 'maps' / 'Montreal' / 'Montreal_centerline.csv', delimiter=',')
mu, mv = m[:, 0], m[:, 1]; MS = min(360 / np.ptp(mu), 300 / np.ptp(mv)); mox = 200 - MS * (mu.min() + mu.max()) / 2; moy = 160 + MS * (mv.min() + mv.max()) / 2
def mview(x, y): return mox + MS * np.asarray(x), moy - MS * np.asarray(y)
def md(x, y, step=3):
    X, Y = mview(x[::step], y[::step]); return 'M' + ' '.join('%.1f %.1f' % p for p in zip(X, Y))
montreal = md(m[:, 0], m[:, 1]) + 'Z'
bug = {'file': 'montreal.svg', 'road_px': r(m[:, 2:].sum(1).mean() * MS, 2), 'seed': 102, 'model': 'tracks6_b_sac_s1_600k', 'runs': {}}
for k in ('bug/alone', 'bug/after_spa', 'fix/alone', 'fix/after_spa'):
    s = json.loads(str(b[k + '/102/summary']))
    bug['runs'][k] = {'outcome': s['outcome'], 'distance_m': r(s['distance_m']), 'steps': s['steps'], 'd': md(b[k + '/102/x'], b[k + '/102/y']),
                      'end': [r(p) for p in mview(b[k + '/102/x'][-1], b[k + '/102/y'][-1])]}
    if s['outcome'] == 'dnf':
        bug['runs'][k]['end'] = [r(p) for p in mview(b[k + '/102/x'][-2], b[k + '/102/y'][-2])]

SVG = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">\n<!-- %s centre line, from f1tenth_racetracks (https://github.com/f1tenth/f1tenth_racetracks), GPL-3.0: see LICENSE in this folder.\n'
       '     Changed: one point in three, rotated and scaled to this view box by tools/v4/crash/make_case.py. -->\n<path id="centre" d="%s"/>\n</svg>\n')
TRACKS.mkdir(parents=True, exist_ok=True)
(TRACKS / 'melbourne.svg').write_text(SVG % ('0 0 800 420', 'Melbourne', centre), encoding='utf-8', newline='\n')
(TRACKS / 'montreal.svg').write_text(SVG % ('0 0 400 320', 'Montreal', montreal), encoding='utf-8', newline='\n')
out = {'race': race, 'grids': grids, 'bug': bug}
OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('wrote', OUT, OUT.stat().st_size, 'bytes; crash step', crash, 'speed', race['rain']['crash']['speed'], 'lies', race['rain']['crash']['lie_ang'], race['rain']['crash']['lie_truth_m'])
print('fixed rest (filtered crash scan)', race['fixed']['rest'])
print('rain rest', race['rain']['rest'])
