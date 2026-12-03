"""Résout les extraits de 30 s de la radio (api/me.json -> soundtrack.stations[].tracks).

On lit les identifiants des morceaux sur la page publique de ma playlist Apple Music
(soundtrack.playlists, id "apple"), puis l'API publique iTunes Lookup (pays : FR) donne
pour chacun l'extrait, la page du titre et la pochette. Un titre de station est associé
au morceau de la playlist dont l'artiste et le titre correspondent ; sinon, on le cherche
avec iTunes Search. Rien n'est téléchargé : le navigateur du visiteur lit l'extrait chez Apple.

    python tools/tracks.py            # résout les titres qui n'ont pas encore d'extrait
    python tools/tracks.py --refresh  # tout recalculer
"""
import json, re, sys, time, unicodedata, urllib.parse, urllib.request
from pathlib import Path

ME = Path(__file__).resolve().parent.parent / "api" / "me.json"
API = "https://itunes.apple.com/search?"
LOOKUP = "https://itunes.apple.com/lookup?"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"}


def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[\(\[].*?[\)\]]", " ", s)          # (feat. ...), [Remix]...
    s = re.sub(r"\s-\s.*$", " ", s)                  # " - Single", " - Radio Edit"
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def get(url, as_json=True):
    req = urllib.request.Request(url, headers=UA)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r) if as_json else r.read().decode("utf-8", "replace")
        except Exception:  # 403/429 quand on va trop vite
            time.sleep(8 * (attempt + 1))
    return {} if as_json else ""


def search(term):
    q = urllib.parse.urlencode({"term": term, "entity": "song", "country": "fr", "limit": 25})
    return get(API + q).get("results", [])


def playlist_songs(url):
    """Les morceaux de la playlist publique, avec leur extrait (identifiants lus dans la page)."""
    ids = sorted(set(re.findall(r"/song/[^\"\/]+/(\d+)", get(url, as_json=False))))
    out = []
    for i in range(0, len(ids), 50):
        out += [r for r in get(LOOKUP + urllib.parse.urlencode({"id": ",".join(ids[i:i + 50]), "country": "fr"})).get("results", []) if r.get("wrapperType") == "track"]
        time.sleep(2)
    print(f"playlist: {len(ids)} ids, {len(out)} songs with metadata", flush=True)
    return out


def matches(t, r):
    artists = [norm(a) for a in re.split(r",|&", t["artist"])]
    title, ra, rt = norm(t["title"]), norm(r.get("artistName", "")), norm(r.get("trackName", ""))
    return bool(r.get("previewUrl")) and artists[0] in ra and (rt == title or rt.startswith(title + " ") or title.startswith(rt + " "))


def resolve(t, pool):
    for r in pool:
        if matches(t, r):
            return r
    first = t["artist"].split(",")[0]
    for term in (f'{t["title"]} {first}', f'{norm(t["title"])} {norm(first)}'):
        time.sleep(3.2)
        for r in search(term):
            if matches(t, r):
                return r
    return None


def main():
    refresh = "--refresh" in sys.argv
    me = json.loads(ME.read_text(encoding="utf-8"))
    apple = next((p["url"] for p in me["soundtrack"].get("playlists", []) if p["id"] == "apple"), None)
    pool = playlist_songs(apple) if apple else []
    missing = []
    for st in me["soundtrack"]["stations"]:
        for t in st["tracks"]:
            if t.get("preview") and not refresh:
                continue
            r = resolve(t, pool)
            if not r:
                missing.append(f'{st["id"]}: {t["artist"]} - {t["title"]}')
                for k in ("id", "preview", "url", "art"):
                    t.pop(k, None)
                continue
            t["id"] = r["trackId"]
            t["preview"] = r["previewUrl"]
            t["url"] = r["trackViewUrl"].split("&uo=")[0]
            t["art"] = r.get("artworkUrl100", "").replace("100x100bb", "200x200bb")
            print(f'ok  {st["id"]:7} {t["artist"]} - {t["title"]}  ->  {r["artistName"]} - {r["trackName"]}', flush=True)
    ME.write_text(json.dumps(me, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    for m in missing:
        print("MISSING", m)
    print(f"done, {len(missing)} missing")


if __name__ == "__main__":
    main()
