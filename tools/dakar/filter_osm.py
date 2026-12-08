"""Keeps from the raw Overpass extract only what the city needs, without the names of private places.

    python tools/dakar/filter_osm.py <raw overpass json> tools/dakar/raw/dakar_osm_2026-12-08.json.gz
    python tools/dakar/filter_osm.py <raw overpass json> tools/dakar/raw/rennes_osm_2026-12-08.json.gz rennes

Query (overpass-api.de, 2026-12-08): every way and node with building, highway, natural, landuse, leisure, amenity, man_made,
tourism, aeroway, waterway, place, railway or barrier=wall in the box 14.688,-17.530,14.742,-17.462; `out geom tags`.
Rennes (same tags, box 48.095,-1.722,48.125,-1.652, extract of 2026-12-08) is the city sewn to the east of Dakar.
Names are dropped (guest houses carry people's names) except those of public landmarks and neighbourhoods listed below.
"""
import gzip
import json
import sys

KEEP = {'building', 'building:levels', 'height', 'min_height', 'roof:shape', 'highway', 'surface', 'lanes', 'oneway', 'bridge', 'layer', 'natural',
        'landuse', 'leisure', 'amenity', 'man_made', 'tourism', 'aeroway', 'waterway', 'railway', 'barrier', 'historic', 'place', 'sport', 'religion',
        'water', 'tunnel', 'covered', 'roof:shape', 'roof:colour', 'building:material', 'denotation'}
LANDMARK = ('Monument de la Ren', 'Phare des Mamelles', 'Mosquée de la Divinité', 'Stade Municipal de Ouakam', 'Route de la Corniche Ouest',
            'Corniche des Almadies', 'Pointe des Almadies', 'Tour des mamelles', 'Plage Ouakam', 'Plage des mamelles', 'Mosquée des Mamelles',
            'Rond-Point des Mamelles', 'Rond point des Almadies', 'Baie de Mermoz', 'Université Cheikh Anta Diop', 'Marché Ouakam',
            'Mairie de Ouakam', 'Ouakam', 'Mamelles', 'Mermoz', 'Fann', 'Almadies')
LANDMARK_RENNES = ('Place de la République', 'Parlement de Bretagne', 'Cathédrale Saint-Pierre', 'Jardin du Thabor', 'La Vilaine',
                   'Gare de Rennes', 'Les Champs Libres', 'Hôtel de Ville', 'Place Sainte-Anne', 'Opéra de Rennes', 'Place des Lices', 'Rennes')
CROP = [48.1097 - 0.0112, -1.6785 - 0.0204, 48.1097 + 0.0112, -1.6785 + 0.0204]
BOX = {'dakar': [14.688, -17.530, 14.742, -17.462], 'rennes': [48.095, -1.722, 48.125, -1.652]}


def public(t, n):
    return (t.get('place') or t.get('waterway') or t.get('historic') or t.get('railway') == 'station' or t.get('amenity') in ('theatre', 'arts_centre', 'place_of_worship') or t.get('tourism') in ('artwork', 'attraction', 'viewpoint') or t.get('man_made') == 'lighthouse'
            or t.get('highway') in ('trunk', 'tertiary') or t.get('natural') in ('beach', 'cape') or t.get('leisure')
            or 'Mosquée' in n or n.startswith('Tour des') or t.get('amenity') in ('university', 'marketplace', 'townhall'))


def main(src, dst, region='dakar'):
    marks = LANDMARK_RENNES if region == 'rennes' else LANDMARK
    d = json.load(open(src, encoding='utf-8'))
    out = []
    for e in d['elements']:
        t = e.get('tags', {}); nt = {k: v for k, v in t.items() if k in KEEP}
        n = t.get('name', '')
        if n and any(n.startswith(L) for L in marks) and public(t, n): nt['name'] = n
        if not nt: continue
        if region == 'rennes':                  # only the centre that is drawn (2.8 x 2.2 km around Place de la République), plus a margin
            g = e.get('geometry') or ([{'lat': e['lat'], 'lon': e['lon']}] if 'lat' in e else [])
            if not g or not any(CROP[0] <= q['lat'] <= CROP[2] and CROP[1] <= q['lon'] <= CROP[3] for q in g if q): continue
        f = {'type': e['type'], 'id': e['id'], 'tags': nt}
        for k in ('lat', 'lon', 'geometry', 'bounds'):
            if k in e: f[k] = e[k]
        out.append(f)
    meta = {'source': 'OpenStreetMap via Overpass API (overpass-api.de), extract of 2026-12-08, osm_base ' + d['osm3s']['timestamp_osm_base'],
            'licence': 'ODbL 1.0, © OpenStreetMap contributors', 'bbox': BOX[region],
            'filter': 'tags reduced to geometry and type; names kept only for public landmarks and places'}
    with gzip.open(dst, 'wt', encoding='utf-8') as f: json.dump({'meta': meta, 'elements': out}, f, ensure_ascii=False, separators=(',', ':'))
    print(len(out), 'elements;', sorted({e['tags']['name'] for e in out if 'name' in e['tags']}))


if __name__ == '__main__':
    main(*sys.argv[1:4])
