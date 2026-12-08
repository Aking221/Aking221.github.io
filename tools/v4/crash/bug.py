"""Reproduit le bug S1 avec le code du dépôt : la même course (Montreal, même graine), jouée seule
puis après Spa, sans effacer _last_scan_noise avant reset. Puis la même chose avec l'effacement."""
import inspect, json, sys, textwrap
from dataclasses import replace
import numpy as np
sys.path[:0] = ['.', 'src']
from crashlearn.config import EnvConfig
from crashlearn.env import CrashLearnEnv
from experiments.driver1 import replay as R
from experiments.driver1.evaluate import onnx_predictor
src = textwrap.dedent(inspect.getsource(R.replay_episode)).replace('sim._last_scan_noise = None', 'pass')
ns = dict(R.__dict__); exec(src, ns); buggy = ns['replay_episode']
run_dir = R.RESULTS_DIR / 'tracks6_b_sac_s1_600k'
run = json.loads((run_dir / 'run.json').read_text(encoding='utf-8')); p = run['evaluation_protocol']
predict = onnx_predictor(run_dir / 'models' / 'model.onnx')
def fresh(): return CrashLearnEnv(replace(EnvConfig.from_config(run['config']), max_steps=p['max_steps']))
out = {}
for fix, play in (('bug', buggy), ('fix', R.replay_episode)):
    for order in ('alone', 'after_spa'):
        env = fresh()
        if order == 'after_spa':
            for s in p['seeds']: play(predict, env, 'Spa', s)
        for s in p['seeds']:
            ep = play(predict, env, 'Montreal', s)
            out[f'{fix}/{order}/{s}/summary'] = json.dumps(ep['summary'])
            for k in ('x', 'y', 'speed'): out[f'{fix}/{order}/{s}/{k}'] = ep['arrays'][k]
            print(fix, order, s, ep['summary']['outcome'], ep['summary']['steps'], round(ep['summary']['distance_m'], 1), flush=True)
        env.close()
np.savez_compressed(sys.argv[1], **out)
