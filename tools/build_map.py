"""Build data/map.json: rooms, quick-find places, and the walking graph.

Run:  python3 tools/build_map.py
Coordinates are pixels on assets/campus-map.png (3300 x 2550). To check the graph,
open the app with  ?debug=graph  (localhost only) and look at the Map tab.

How it works: hallways and outdoor paths are listed below as straight segments
between named points. Each room or place has a pin (where its label is) and is
joined to the nearest segment that carries one of its allowed tags; that join
point becomes a graph node. The app runs Dijkstra on the result.
"""
import json, math, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 3300, 2550

def h(x, y):  # point measured on the half-size (1650 x 1275) image
    return [x * 2, y * 2]

def n(x, y):  # normalized point (0-1)
    return [round(x * W), round(y * H)]

# ---- named points (half-size image pixels) ----
P = {
    # main building, indoors
    'h1w': h(75, 615), 'h1e': h(528, 615),          # north hallway (112-116 / 108-111)
    'h2w': h(75, 785), 'h2e': h(365, 785),          # south hallway (101-103 / 104-107)
    'v1n': h(365, 615), 'v1s': h(365, 870),         # hallway west of 117-119
    'v2n': h(528, 520), 'v2s': h(528, 870),         # hallway east of 120-122 (library side)
    'h3e': h(745, 870),                              # hallway above the MPR, east exit
    'v1b': h(365, 1110),                             # corridor west of the MPR down to the office
    # front of campus (100 Administrative Office lobby) and the south side
    'front': h(415, 1120),
    's1': h(545, 1115), 's2': h(705, 1112), 's3': h(770, 1000),
    # west and north outside paths
    'wx1': h(50, 615), 'wx2': h(50, 785), 'wx0': h(50, 520),
    'n1': h(200, 520), 'n2': h(200, 440), 'n3': h(528, 440),
    'g1': h(780, 470), 'gym': h(918, 330),
    # quad
    'e2': h(790, 870), 'w300': h(845, 622), 'p300a': h(882, 632), 'p300b': h(1300, 392),
    'u400': h(1219, 460), 'c400': h(1444, 850), 'l400': h(1044, 1100), 'd501': h(1003, 1030),
}

# ---- segments: (a, b, tag) ----
SEG = [
    ('h1w', 'v1n', 'main'), ('v1n', 'h1e', 'main'), ('h1e', 'v2n', 'main'), ('h1e', 'v2s', 'main'),
    ('h2w', 'h2e', 'main'), ('v1n', 'h2e', 'main'), ('h2e', 'v1s', 'main'),
    ('v1s', 'v2s', 'main'), ('v2s', 'h3e', 'main'),
    ('v1s', 'v1b', 'office'), ('v1b', 'front', 'office'),
    ('front', 's1', 'south'), ('s1', 's2', 'south'), ('s2', 's3', 'south'), ('s3', 'e2', 'south'),
    ('h3e', 'e2', 'quad'),
    ('h1w', 'wx1', 'west'), ('h2w', 'wx2', 'west'), ('wx1', 'wx2', 'west'), ('wx1', 'wx0', 'west'),
    ('wx0', 'n1', 'north'), ('n1', 'n2', 'north'), ('n2', 'n3', 'north'), ('n3', 'v2n', 'north'),
    ('n3', 'g1', 'north'), ('g1', 'gym', 'gym'), ('g1', 'w300', 'quad'),
    ('w300', 'p300a', 'b300'), ('p300a', 'p300b', 'b300'),
    ('u400', 'c400', 'b400'), ('c400', 'l400', 'b400'),
    ('e2', 'w300', 'quad'), ('e2', 'p300a', 'quad'), ('e2', 'u400', 'quad'), ('e2', 'c400', 'quad'),
    ('e2', 'l400', 'quad'), ('e2', 'd501', 'quad'), ('s3', 'd501', 'quad'), ('s3', 'l400', 'quad'),
    ('p300a', 'u400', 'quad'), ('p300a', 'c400', 'quad'), ('p300b', 'u400', 'quad'),
    ('d501', 'l400', 'quad'), ('d501', 'c400', 'quad'),
]

# ---- rooms: number, teacher names shown on the public map, label top (normalized), tags ----
# Names come from the map picture (the PDF text layer misplaces some).
ROOMS = [
    ('101', ['Lao'], .188, .649, 'main'), ('102', ['Ruvalcaba'], .106, .649, 'main'),
    ('103', ['K. Lee'], .062, .649, 'main'), ('104', ['T. Tran'], .062, .569, 'main'),
    ('105', ['DiDonato'], .106, .569, 'main'), ('106', ['M. Lee'], .147, .569, 'main'),
    ('107', ['E. Choi'], .188, .569, 'main'), ('108', ['Beadel'], .188, .509, 'main'),
    ('109', ['Gubernat'], .147, .509, 'main'), ('110', ['Nadeau'], .106, .509, 'main'),
    ('111', ['McKeller'], .062, .509, 'main'), ('112', ['Wang'], .054, .430, 'main'),
    ('113', ['Watson'], .082, .430, 'main'), ('114', [], .108, .430, 'main'),
    ('115', ['Troudy'], .134, .430, 'main'), ('116', ['Ise'], .170, .430, 'main'),
    ('117', ['Macias'], .244, .509, 'main'), ('118', ['Chung'], .244, .569, 'main'),
    ('119', ['Flannigan'], .244, .629, 'main'), ('120', ['Dempsey'], .286, .629, 'main'),
    ('121', ['Mang'], .286, .569, 'main'), ('122', ['Pak'], .286, .509, 'main'),
    ('123', ['CCNN'], .340, .563, 'main'), ('124', ['York'], .386, .569, 'main'),
    ('125', ['A. Kim'], .345, .626, 'main'), ('126', ['H. Choi'], .391, .626, 'main'),
    ('127', ['Nicoll'], .443, .626, 'main'),
    ('128', [], .412, .706, 'main', 'Teen Scene'), ('129', [], .412, .759, 'main', 'ASB'),
    ('201', ['Desai'], .261, .376, 'north', '6th Grade Boys PE'),
    ('202', ['Prudhomme'], .205, .377, 'north', '6th Grade Girls PE'),
    ('203', ['Barrera'], .072, .357, 'north'),
    ('204', ['Skadsem', 'T. Lee'], .208, .266, 'north', '7th/8th Grade Girls PE'),
    ('205', [], .305, .275, 'north', 'Activity Room'),
    ('206', ['Lopez', 'McElroy'], .352, .266, 'north', '7th/8th Grade Boys PE'),
    ('207', [], .608, .184, 'gym', 'Gymnasium'),
    ('301', ['Davis'], .577, .369, 'b300'), ('302', ['Bausman'], .648, .316, 'b300'),
    ('303', ['Barr'], .719, .263, 'b300'),
    ('401', ['Robertson'], .664, .884, 'b400'), ('402', ['Haro'], .700, .858, 'b400'),
    ('403', ['Hildebrandt'], .735, .831, 'b400'), ('404', ['Najera'], .771, .804, 'b400'),
    ('405', ['Swartz'], .807, .778, 'b400'), ('406', ['Lew'], .842, .751, 'b400'),
    ('407', ['Rubio'], .878, .725, 'b400'), ('408', [], .910, .675, 'b400', 'Staff Room / Clock Tower'),
    ('413', ['Kennedy'], .900, .620, 'b400'), ('414', ['Gibbons'], .879, .574, 'b400'),
    ('415', ['Tronske'], .859, .528, 'b400'), ('416', ['Miller'], .838, .482, 'b400'),
    ('417', ['Reutzel'], .817, .435, 'b400'), ('418', ['Patterson'], .797, .389, 'b400'),
    ('419', ['Darby'], .776, .343, 'b400'),
    ('501', [], .578, .853, 'node:d501', 'Food Services'),
]

# ---- quick-find places: id, label, kind, pin (normalized), tags, search words ----
PLACES = [
    ('front', 'Front of campus', 'front', n(.26, .878), 'node:front', 'front entrance office'),
    ('office', 'Front Office (100)', 'office', n(.252, .872), 'node:front', 'front office attendance 100 administrative'),
    ('counselors', 'Counselors (SSRA)', 'counselors', n(.252, .467), 'main', 'counselor counselors ssra villanueva ebel tran psych'),
    ('library', 'Library', 'library', n(.375, .497), 'main', 'library books'),
    ('nurse', 'Nurse', 'nurse', n(.277, .84), 'office', 'nurse health'),
    ('gym', 'Gym (207)', 'gym', n(.607, .209), 'gym', 'gym gymnasium 207'),
    ('mpr', 'Multi Purpose Room', 'mpr', n(.276, .752), 'main', 'mpr multi purpose room'),
    ('cafeteria', 'Cafeteria (501)', 'cafeteria', n(.57, .875), 'node:d501', 'cafeteria lunch food services 501'),
    ('asb', 'ASB (129)', 'asb', n(.418, .78), 'main', 'asb student store 129'),
    ('speech', 'Speech', 'other', n(.346, .54), 'main', 'speech'),
    ('activity', 'Activity Room (205)', 'other', n(.31, .296), 'north', 'activity room 205'),
    ('teenscene', 'Teen Scene (128)', 'other', n(.412, .716), 'main', 'teen scene 128'),
    ('principal', 'Principal (Cruz)', 'other', n(.277, .918), 'node:front', 'principal cruz'),
    ('ap', 'Assistant Principal (Kang)', 'other', n(.306, .832), 'node:front', 'assistant principal ap kang'),
    ('rr-library', 'Restrooms by the library', 'restroom', n(.36, .416), 'north main', 'restroom bathroom'),
    ('rr-100s', 'Restrooms by 101 and 102', 'restroom', n(.15, .648), 'main', 'restroom bathroom'),
    ('rr-south', 'Restrooms by the MPR (south)', 'restroom', n(.39, .837), 'south', 'restroom bathroom'),
    ('rr-300', 'Restrooms by the 300 building', 'restroom', n(.53, .42), 'b300', 'restroom bathroom'),
]

nodes = {k: list(v) for k, v in P.items()}
edges = [(a, b, t) for a, b, t in SEG]

def proj(p, a, b):
    ax, ay = a; bx, by = b; px, py = p
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    q = [ax + t * dx, ay + t * dy]
    return q, math.hypot(px - q[0], py - q[1]), t

def attach(pin, tags, nid):
    if tags.startswith('node:'):
        return tags[5:]
    tags = tags.split()
    best = None
    for i, (a, b, t) in enumerate(edges):
        if t not in tags:
            continue
        q, d, tt = proj(pin, nodes[a], nodes[b])
        if best is None or d < best[0]:
            best = (d, i, q, tt)
    d, i, q, tt = best
    a, b, t = edges[i]
    if tt <= 0.001:
        return a
    if tt >= 0.999:
        return b
    nodes[nid] = [round(q[0]), round(q[1])]
    edges[i:i + 1] = [(a, nid, t), (nid, b, t)]
    return nid

rooms = []
for r in ROOMS:
    num, names, x, y, tags = r[:5]
    label = r[5] if len(r) > 5 else None
    pin = n(x + 0.006, y + 0.016)
    node = attach(pin, tags, 'r' + num)
    rooms.append({'id': num, 'name': label, 'teachers': names, 'x': pin[0], 'y': pin[1], 'node': node})

places = []
for pid, label, kind, pin, tags, words in PLACES:
    node = attach(pin, tags, 'p_' + pid)
    places.append({'id': pid, 'label': label, 'kind': kind, 'x': pin[0], 'y': pin[1], 'node': node, 'search': words})

out = {
    'note': 'Generated by tools/build_map.py. Edit that file, not this one. Coordinates are pixels on the map image.',
    'image': {'src': 'assets/campus-map-web.png', 'width': W, 'height': H},
    'frontOfCampus': 'front',
    'showTeacherNames': True,
    'nodes': nodes,
    'edges': [[a, b] for a, b, t in edges],
    'rooms': rooms,
    'places': places,
}
with open(os.path.join(ROOT, 'data', 'map.json'), 'w') as f:
    json.dump(out, f, indent=1)
print(len(nodes), 'nodes', len(edges), 'edges', len(rooms), 'rooms', len(places), 'places')

# debug picture
try:
    from PIL import Image, ImageDraw
    im = Image.open(os.path.join(ROOT, 'assets', 'campus-map.png')).convert('RGB')
    d = ImageDraw.Draw(im)
    for a, b, t in edges:
        d.line(nodes[a] + nodes[b], fill=(0, 140, 255), width=6)
    for k, (x, y) in nodes.items():
        d.ellipse([x - 9, y - 9, x + 9, y + 9], fill=(255, 0, 0))
    for r in rooms + places:
        x, y = r['x'], r['y']
        d.line([x, y] + nodes[r['node']], fill=(0, 170, 0), width=4)
        d.ellipse([x - 12, y - 12, x + 12, y + 12], outline=(0, 170, 0), width=5)
    im.resize((1650, 1275)).save(os.environ.get('MAPDEBUG', '/dev/null'), 'JPEG', quality=85)
except Exception as e:
    print('debug image skipped:', e)
