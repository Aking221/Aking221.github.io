# aking221.github.io

Portfolio of **Abdou Aziz Daback Ba**, backend and infrastructure engineer
(OVHcloud apprentice, MSc at Epitech Rennes, open to a full-time role from September 2027).

> If I can't replay it, I don't trust it.

## Four ways in

| Page | What it is |
|---|---|
| [`index.html`](https://aking221.github.io/) | A coastal city at golden hour, built in three.js. Each district is a chapter; **Watch my story** flies the camera through nine scenes. |
| [`story.html`](https://aking221.github.io/story.html) | The same story as a scrolling read, with a particle scene. |
| [`match.html`](https://aking221.github.io/match.html) | Paste a job offer: every requirement is matched against evidence from my experience. |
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

## Contact

abdou-aziz-daback.ba@epitech.eu · [LinkedIn](https://linkedin.com/in/abdou-aziz-dabackba) · [GitHub](https://github.com/Aking221)
