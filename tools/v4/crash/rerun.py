"""Rejoue une course de driver1 avec le code du dépôt (non modifié), en enregistrant à chaque pas
le balayage LiDAR complet, les rayons corrompus par la pluie et l'observation reçue par le modèle.
Usage (depuis la racine du dépôt) : python rerun.py <out.npz> <weather|school> <features> <track> <seed>"""
import json, sys
from dataclasses import replace
import numpy as np
sys.path[:0] = ['.', 'src']
from crashlearn.config import EnvConfig
from crashlearn.env import CrashLearnEnv
from crashlearn.rewards.base import STATUS_ACTIVE
from experiments.driver1.evaluate import onnx_predictor
from experiments.driver1.weather import PRESETS, apply_weather
from experiments.driver1.replay import replay_episode, RESULTS_DIR

out, weather, features, track, seed = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]); RUN = sys.argv[6] if len(sys.argv) > 6 else 'ens_top5_med'
run_dir = RESULTS_DIR / RUN
run = json.loads((run_dir / 'run.json').read_text(encoding='utf-8'))
cfg = replace(EnvConfig.from_config(run['config']), features=features)
env = CrashLearnEnv(replace(cfg, max_steps=run['evaluation_protocol']['max_steps']))
if weather != 'school': apply_weather(env, PRESETS[weather])
predict = onnx_predictor(run_dir / 'models' / 'model.onnx')
sim = env._sim._get_sim(); ego = env.config.ego_slot
rec = {'scan': [], 'clean': [], 'obs': []}
def spy(obs):
    rec['obs'].append(np.asarray(obs, dtype=np.float32).copy())
    seen = np.asarray(env._sim.get_obs(ego)['lidar'], dtype=np.float32)          # ce que le capteur rend, pluie comprise
    clean = np.asarray(type(sim).get_obs(sim, ego)['lidar'], dtype=np.float32)  # même pas, sans les rayons corrompus
    rec['scan'].append(seen.copy()); rec['clean'].append(clean.copy())
    return predict(obs)
ep = replay_episode(spy, env, track, seed)
env.close()
np.savez_compressed(out, **{k: np.stack(v) for k, v in rec.items()}, **{'traj_' + k: v for k, v in ep['arrays'].items()})
print(json.dumps(ep['summary']))
