# aking221.github.io

Portfolio of **Abdou Aziz Daback Ba**, backend and infrastructure engineer
(OVHcloud apprentice, MSc at Epitech Rennes, open to a full-time role from September 2027).

> If I can't replay it, I don't trust it.

## Five ways in

| Page | What it is |
|---|---|
| [`index.html`](https://aking221.github.io/) | A coastal city at golden hour, built in three.js. Each district is a chapter; **Watch my story** flies the camera through nine scenes. |
| [`story.html`](https://aking221.github.io/story.html) | The same story as a scrolling read, with a particle scene. |
| [`match.html`](https://aking221.github.io/match.html) | Paste a job offer: every requirement is matched against evidence from my experience. |
| [`replay.html`](https://aking221.github.io/replay.html) | My team's quantum decoder (3rd of 92), ported to JavaScript: it runs in your browser and gives the same SHA-256 fingerprint as the Python + Numba original. |
| [`cv.html`](https://aking221.github.io/cv.html) | A printable one-page CV, in French or English, that can be tailored to an offer. |

## One source of truth

[`api/me.json`](https://aking221.github.io/api/me.json) holds everything: experience, projects,
hackathons, skills, decision records and the nine story scenes. The rest reads it:

- the story mode of the 3D city and the CV;
- the match tool and the command palette (<kbd>Ctrl</kbd> <kbd>K</kbd>);
- `tools/build.py`, which writes [`api/resume.json`](https://aking221.github.io/api/resume.json) (JSON Resume) and [`abdou.vcf`](https://aking221.github.io/abdou.vcf);
- `tools/story.py`, which builds `story.html` from the chapters of `index.html`, the decision records and the JSON-LD.

```bash
curl -s https://aking221.github.io/api/me.json | jq .availability
```

## Run it locally

No build step, no framework, no tracker. Any static server works:

```bash
python -m http.server 8000
# after editing api/me.json or the chapters of index.html:
python tools/build.py
python tools/story.py
python tools/tracks.py   # after adding a song to a radio station
```

## The city

- three.js r170, vendored in `vendor/` and loaded through an import map.
- The geometry is procedural: hotels, condos, towers and low-rise blocks are merged per material, and palms and trees are instanced.
- Rendering: HDR target with MSAA, planar water reflection, PMREM environment from the sky, then height fog, god rays and SSAO in one pass, bloom, ACES tone mapping and a film grade.
- Three times of day (golden hour, blue hour, night) on <kbd>N</kbd>.
- Quality adapts to the device, or you can force it with `?q=high`, `?q=mid` or `?q=low`.
- A radio (`music.js`) that tells the same story as my playlists, from +221 to +33: all 147 songs of my Apple Music favourites, in eight stations (**221 FM** mbalax, **Afro Wave**, **+596** shatta and bouyon, **+33** afro-trap, **Kickage** hard French rap and drill, **+1** US rap, **Nuvole** slow songs, **My Way** classics). Each plays the official 30-second previews, streamed straight from Apple Music with a link to each track; nothing is hosted here. Two decks run through Web Audio: songs crossfade, and when you move to another place the old station fades out muffled while the new one opens as the camera lands. The overview follows the time of day, the place beacons pulse on the bass, and in story mode each cut waits for the next beat. `tools/tracks.py` reads the song ids from the public playlist and resolves the previews with the iTunes Lookup API. <kbd>M</kbd> turns the sound off.
- Keys: <kbd>1</kbd>–<kbd>7</kbd> places, <kbd>S</kbd> story, <kbd>N</kbd> time of day, <kbd>M</kbd> music, <kbd>T</kbd> terminal, <kbd>Ctrl</kbd> <kbd>K</kbd> search.
- Without WebGL, the classic view shows the same content; with reduced motion, the story waits for you instead of playing on its own.

## Replay

`replay.html` is the proof behind the line "I only trust what I can replay".

- `qec/decoder.js` is a line-by-line port of team FRode's decoder (beam maximum likelihood with a confidence cascade, [GeranLeDev/QEC_Decoder_Hakathon_2026](https://github.com/GeranLeDev/QEC_Decoder_Hakathon_2026)). The result depends only on the order in which states are created and on IEEE 754 arithmetic done in the same order, so the hash table and the number of workers change nothing.
- `qec/model.json` holds the error model of the two official circuits (`tools/qec_export.py`, needs `stim`). The circuits come from the hackathon tools, MIT licence (`qec/LICENSE-circuits`).
- Shots are sampled with xoshiro128** seeded by splitmix32; basis X uses the seed, basis Z the seed + 1.
- `tools/qec_reference.py` samples the same shots, decodes them with the original Python + Numba decoder, and writes the SHA-256 of the answers to `qec/reference.json`. The page computes the same fingerprint on 1 to 8 Web Workers and compares: seeds 13, 92 and 2026 match bit for bit, 20,000 shots included.

```sh
pip install numpy==2.2.6 stim==1.16.0 numba==0.68.1
python tools/qec_export.py
python tools/qec_reference.py path/to/frode/submission_template/decoder.py
```

## Credits

- African Renaissance Monument 3D model: this work is based on ["statut de la rennaissance senegal"](https://sketchfab.com/3d-models/statut-de-la-rennaissance-senegal-e7bb88baecbd4f0d9975d949fba5c505) by [dobidomb](https://sketchfab.com/dobidomb), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Simplified and compressed for the web (`models/monument.glb`).
- Palm tree 3D model: ["Realistic Palm Tree 4 Free"](https://sketchfab.com/3d-models/realistic-palm-tree-4-free-917c18d6b2d04d33950dea6e20bc074f) by [Next Spring](https://sketchfab.com/NextSpring), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Compressed for the web (`models/palm.glb`).
- Baobab 3D model: ["Realistic HD African continental baobab (11/20)"](https://sketchfab.com/3d-models/realistic-hd-african-continental-baobab-1120-3a5e785df05e4b4f88954887e62b6bd2) by [PlantCatalog](https://sketchfab.com/PlantCatalog), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Simplified and compressed (`models/baobab.glb`).
- Pirogue 3D model: ["Piroga (pirogue)"](https://sketchfab.com/3d-models/piroga-pirogue-36b2e4c732834705880f44e3981f5ed8) by [Alex Martire](https://sketchfab.com/alexmartire), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Compressed and recoloured (`models/pirogue.glb`).
- Building 3D models, simplified and compressed for the web (`models/b_*.glb`):
  - ["Hi rise apartment building"](https://sketchfab.com/3d-models/none-f8c0a550cd1e441f85b46caeba6632f3) and ["Miami style condominium"](https://sketchfab.com/3d-models/none-b3e16399830045a7b67ec8e02447fd27) by [aitortilla01](https://sketchfab.com/aitortilla01), [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).
  - ["Modular modernist mediterranean buildings kit"](https://sketchfab.com/3d-models/none-77d55a1a3d144af2975b22b4b439d854) and ["Modular modernist eclectic building"](https://sketchfab.com/3d-models/none-7003371cd8ba430c819ebd78eb0594cf) by [ChristosRami.studio](https://sketchfab.com/ChristosRami.studio), [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).
  - ["Stylized Urban Building – Tier I"](https://sketchfab.com/3d-models/none-b121c0122a0348bca2630b95dedf8767) by [Mrigua Mohamed](https://sketchfab.com/mrigua), [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).
- Monument photo on the reading page: ["African Renaissance Monument Dakar 2025.jpg"](https://commons.wikimedia.org/wiki/File:African_Renaissance_Monument_Dakar_2025.jpg), Wikimedia Commons, CC0.
- Photo materials in `tex/` (stucco, concrete, asphalt, sand, rock, paving): [Poly Haven](https://polyhaven.com), CC0.
- [three.js](https://threejs.org) (MIT), vendored in `vendor/`.

## Contact

abdou-aziz-daback.ba@epitech.eu · [LinkedIn](https://linkedin.com/in/abdou-aziz-dabackba) · [GitHub](https://github.com/Aking221)
