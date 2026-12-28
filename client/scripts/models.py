"""
Gói các model trên Poly Pizza thành một file nhỏ cho game: src/scene/animals.bin.

Mỗi động tác được "nướng" sẵn thành vài tư thế (vị trí từng đỉnh), để game vẽ cả đàn trong một
lượt mà không phải tính xương. Đỉnh trùng nhau được gộp, màu lấy từ vật liệu hoặc ảnh màu.
Mọi model quay mặt về +X, chân ở y = 0.

Tải model (cần khóa API của Poly Pizza trong biến môi trường, đừng ghi khóa vào file):
    POLY_PIZZA_KEY=... python scripts/models.py fetch <thư mục>
Gói lại:
    python scripts/models.py pack <thư mục> [ảnh xem thử.png]
Cần: pip install numpy pillow
"""
import heapq
import io
import json
import os
import struct
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

FAR = 'far' in sys.argv
OUT = Path(__file__).parent.parent / 'src' / 'scene' / 'animals.bin'
LAND = dict(idle=('Idle', 10), walk=('Walk', 14), run=('Gallop', 10), eat=('Eating', 16))
# id trên Poly Pizza, (trục đo, cỡ), các động tác lấy từ model, độ sáng
MODELS = {
    'rabbit': ('9OBTRVYUSmt', ('x', 0.86), {}, 1.5),
    'fox': ('Bc97C66HKi', ('x', 1.95), LAND, 1.35),
    'deer': ('T6Cs7tmMHJ', ('y', 1.8), LAND, 1.3),
    'stag': ('tQdzbZ1Cmw', ('y', 2.45), LAND, 1.3),
    'wolf': ('P1gU3Qkr9r', ('x', 2.3), LAND, 1.3),
    'sheep': ('C39AUXUUes', ('x', 1.2), {}, 1.2),
    'dog': ('wcWiuEqwzq', ('x', 1.65), LAND, 1.3),
    'frog': ('cwyNyIba6WE', ('x', 0.72), {}, 0.8),
    'heron': ('74guNhJR5Ij', ('y', 1.8), {}, 1.0),
    'stork': ('iO3aMS7KK8', ('z', 2.7), {}, 1.0),
    'buffalo': ('a8PIIYwF7r', ('x', 2.35), LAND, 2.2),
    # Dê núi nặn lại từ model trâu: lông trắng, cổ và vai dày, sừng đen cong về sau, có râu
    'goat': ('a8PIIYwF7r', ('x', 1.62), LAND, 1.0),
}
# Số tam giác của bản nhìn xa; con nhỏ và đông thì ít hơn
FAR_TRIANGLES = dict(goat=300, rabbit=190, frog=150, heron=240, stork=240, sheep=280)
DARK_ON_GOAT = ('Hooves', 'Muzzle', 'Eye_Black')
TYPES = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def quat(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


class Glb:
    def __init__(self, path):
        raw = Path(path).read_bytes()
        n = struct.unpack('<I', raw[12:16])[0]
        self.j = json.loads(raw[20:20 + n])
        self.bin = raw[28 + n:]
        self.parent = {c: i for i, x in enumerate(self.j['nodes']) for c in x.get('children', [])}

    def view(self, i):
        v = self.j['bufferViews'][i]
        o = v.get('byteOffset', 0)
        return self.bin[o:o + v['byteLength']], v.get('byteStride')

    def read(self, i):
        a = self.j['accessors'][i]
        raw, stride = self.view(a['bufferView'])
        t, w = np.dtype(TYPES[a['componentType']]), WIDTH[a['type']]
        stride = stride or t.itemsize * w
        raw = np.frombuffer(raw, np.uint8)[a.get('byteOffset', 0):]
        rows = np.lib.stride_tricks.as_strided(raw, (a['count'], t.itemsize * w), (stride, 1))
        out = np.ascontiguousarray(rows).view(t).reshape(a['count'], w)
        return out / np.iinfo(t).max if a.get('normalized') else out

    def clip(self, name):
        found = [a for a in self.j['animations'] if a['name'].split('|')[-1] == name]
        tracks = []
        for c in found[0]['channels']:
            s = found[0]['samplers'][c['sampler']]
            tracks.append((c['target']['node'], c['target']['path'], self.read(s['input'])[:, 0], self.read(s['output']).astype(float)))
        return tracks, max(t[-1] for _, _, t, _ in tracks)

    def pose(self, tracks, at):
        moved = {}
        for node, path, times, values in tracks:
            k = int(np.clip(np.searchsorted(times, at) - 1, 0, max(0, len(times) - 2)))
            a, b = values[k], values[min(k + 1, len(values) - 1)]
            span = times[min(k + 1, len(times) - 1)] - times[k]
            f = float(np.clip((at - times[k]) / span, 0, 1)) if span > 0 else 0
            if path == 'rotation' and a @ b < 0:
                b = -b
            v = a + (b - a) * f
            moved[node, path] = v / np.linalg.norm(v) if path == 'rotation' else v
        world = {}

        def of(i):
            if i not in world:
                x, m = self.j['nodes'][i], np.eye(4)
                if 'matrix' in x:
                    m = np.array(x['matrix'], float).reshape(4, 4).T
                else:
                    get = lambda p, d: moved.get((i, p), np.array(x.get(p, d), float))
                    m[:3, :3] = quat(get('rotation', [0, 0, 0, 1])) * get('scale', [1, 1, 1])
                    m[:3, 3] = get('translation', [0, 0, 0])
                world[i] = of(self.parent[i]) @ m if i in self.parent else m
            return world[i]

        return of


def parts(g):
    """Từng mảnh lưới: đỉnh theo từng tam giác, màu mỗi tam giác, xương."""
    for i, node in enumerate(g.j['nodes']):
        if 'mesh' not in node:
            continue
        for p in g.j['meshes'][node['mesh']]['primitives']:
            at = p['attributes']
            idx = g.read(p['indices'])[:, 0].astype(int).reshape(-1, 3)
            m = g.j['materials'][p['material']]
            pbr = m.get('pbrMetallicRoughness', {})
            colour = np.tile(np.array(pbr.get('baseColorFactor', [1, 1, 1, 1])[:3], float), (len(idx), 1))
            if 'baseColorTexture' in pbr:
                t = g.j['textures'][pbr['baseColorTexture']['index']]
                im = np.asarray(Image.open(io.BytesIO(g.view(g.j['images'][t['source']]['bufferView'])[0])).convert('RGB')) / 255
                uv = g.read(at['TEXCOORD_0'])[idx].mean(1) % 1
                h, w = im.shape[:2]
                colour = linear(im[np.minimum((uv[:, 1] * h).astype(int), h - 1), np.minimum((uv[:, 0] * w).astype(int), w - 1)])
            elif node.get('name', '').startswith('stork'):
                colour = g.read(at['COLOR_0'])[idx][..., :3].mean(1)
            yield i, node, p, idx, colour, m.get('name', '')


def horns(g, head, skin):
    """Sừng trâu nước: hai ống cong ngang ra rồi vuốt về sau, bám theo xương đầu."""
    rings, sides = 9, 6
    tris, pos = [], []
    for s in (-1, 1):
        base = len(pos)
        for r in range(rings):
            t = r / (rings - 1)
            a = t * 2.0
            c = np.array([s * (0.12 + 0.62 * np.sin(a)), 0.12 + 0.1 * t + 0.34 * t * t, -0.62 * (1 - np.cos(a)) * 0.75])
            size = 0.095 * (1 - t) ** 0.7 + 0.008
            for k in range(sides):
                b = k / sides * 2 * np.pi
                pos.append(c + size * np.array([-np.sin(a) * np.cos(b) * s, np.sin(b), np.cos(a) * np.cos(b)]))
        for r in range(rings - 1):
            for k in range(sides):
                a, b = base + r * sides + k, base + r * sides + (k + 1) % sides
                quad = [(a, b, a + sides), (b, b + sides, a + sides)]
                tris += quad if s < 0 else [q[::-1] for q in quad]
    return np.array(pos), np.array(tris)


def goat(rows, tail):
    """Trâu thành dê núi: thân ngắn và cao hơn, lông dài dưới bụng, đuôi cụt."""
    x, y = rows[0][:, 0], rows[0][:, 1]
    belly = np.exp(-((y / y.max() - 0.45) / 0.16) ** 2) * (np.abs(x) < 0.36 * np.ptp(x)) * (y < 0.55 * y.max())
    out = rows.copy()
    out[..., 1] -= belly * 0.05 * y.max()
    # Dồn đuôi về gốc đuôi ở từng tư thế.
    root = out[:, tail][:, np.argmax(x[tail] + y[tail])][:, None]
    out[:, tail] = root + (out[:, tail] - root) * 0.22
    return out * [0.86, 1.1, 0.92]


def curl(side):
    """Sừng dê: ống thon cong lên rồi vuốt về sau."""
    rings, sides = 6, 5
    pos, tris = [], []
    for r in range(rings):
        t = r / (rings - 1)
        a = 0.35 + t * 1.15
        c = np.array([0.02 - 0.3 * (1 - np.cos(a)), 0.27 * np.sin(a) - 0.09, side * (0.055 + 0.035 * t)])
        size = 0.036 * (1 - t) ** 0.8 + 0.004
        for k in range(sides):
            b = k / sides * 2 * np.pi
            pos.append(c + size * np.array([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)]))
    for r in range(rings - 1):
        for k in range(sides):
            a, b = r * sides + k, r * sides + (k + 1) % sides
            tris += [(a, a + sides, b), (b, a + sides, b + sides)]
    return np.array(pos)[np.array(tris)].reshape(-1, 3)


def beard():
    top = [np.array(p) for p in ((0.04, 0, 0.03), (0.04, 0, -0.03), (-0.06, 0.01, 0))]
    tip = np.array([-0.04, -0.13, 0])
    return np.concatenate([[top[i], tip, top[(i + 1) % 3]] for i in range(3)])


def bake(name, path):
    _, (axis, size), clips, bright = MODELS[name]
    g = Glb(path)
    rest = g.pose([], 0)
    chunks, colours, names = [], [], []
    for node, spec, p, idx, colour, material in parts(g):
        if name in ('buffalo', 'goat') and material == 'Horns':
            old = g.read(p['attributes']['POSITION'])
            continue
        at = p['attributes']
        chunk = dict(node=node, pos=g.read(at['POSITION'])[idx].reshape(-1, 3).astype(float))
        if 'skin' in spec:
            s = g.j['skins'][spec['skin']]
            joints = np.array(s['joints'])
            w = g.read(at['WEIGHTS_0'])[idx].reshape(-1, 4).astype(float)
            chunk.update(joints=joints[g.read(at['JOINTS_0'])[idx].reshape(-1, 4).astype(int)], weights=w / w.sum(1, keepdims=True),
                         inverse={j: m.reshape(4, 4).T for j, m in zip(joints, g.read(s['inverseBindMatrices']).astype(float))})
        if 'targets' in p:
            chunk['morphs'] = [g.read(t['POSITION'])[idx].reshape(-1, 3) for t in p['targets']]
        chunks.append(chunk)
        colours.append(colour)
        names += [material] * len(idx)

    def posed(of, morph=None):
        out = []
        for c in chunks:
            h = np.c_[c['pos'], np.ones(len(c['pos']))]
            if morph is not None:
                h[:, :3] += c['morphs'][morph]
            if 'joints' in c:
                used = np.unique(c['joints'])
                table = np.zeros((used.max() + 1, 4, 4))
                for j in used:
                    table[j] = of(j) @ c['inverse'][j]
                v = np.einsum('nk,nkij,nj->ni', c['weights'], table[c['joints']], h)
            else:
                v = h @ of(c['node']).T
            out.append(v[:, :3])
        v = np.concatenate(out)
        return np.c_[v[:, 2], v[:, 1], -v[:, 0]]

    rows, spans = [], {}
    if clips:
        for key, (clip, count) in clips.items():
            tracks, secs = g.clip(clip)
            spans[key] = [len(rows), count, round(float(secs), 3), 0]
            for k in range(count):
                rows.append(posed(g.pose(tracks, secs * k / count)))
    elif name == 'stork':
        spans['fly'] = [0, len(chunks[0]['morphs']), 0.7, 0]
        rows = [posed(rest, k) for k in range(len(chunks[0]['morphs']))]
    else:
        spans['idle'] = [0, 1, 1, 0]
        rows = [posed(rest)]
    rows = np.array(rows)
    first = rows[0]
    low, high = first.min(0), first.max(0)
    scale = size / (high - low)['xyz'.index(axis)]
    rows = (rows - [(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2]) * scale
    colour = np.concatenate(colours)

    if name == 'buffalo':
        # Bám sừng vào đầu: tìm phép xoay và dời của đầu ở từng tư thế từ các đỉnh đầu (thuật toán Kabsch).
        joint = next(i for i, x in enumerate(g.j['nodes']) if x.get('name') == 'Head')
        on = np.concatenate([(c['joints'] == joint).astype(float).__mul__(c['weights']).sum(1) > 0.95 for c in chunks])
        head = rows[:, on]
        top = head[0][:, 1].max()
        spot = head[0][head[0][:, 1] > top - 0.12].mean(0)
        pos, tris = horns(g, None, None)
        pos = np.c_[pos[:, 2], pos[:, 1] - 0.16, -pos[:, 0]] * 0.8 + [spot[0], top, 0]
        soup = pos[tris].reshape(-1, 3)
        extra = []
        for f in head:
            a, b = head[0].mean(0), f.mean(0)
            u, _, vt = np.linalg.svd((head[0] - a).T @ (f - b))
            d = np.diag([1, 1, np.sign(np.linalg.det(vt.T @ u.T))])
            extra.append((soup - a) @ (vt.T @ d @ u.T).T + b)
        rows = np.concatenate([rows, np.array(extra)], 1)
        colour = np.concatenate([colour, np.tile(linear(np.array([0.79, 0.74, 0.62])) / bright, (len(tris), 1))])

    if name == 'goat':
        def bone(j):
            return np.concatenate([((c['joints'] == j) * c['weights']).sum(1) for c in chunks])

        tail = sum(bone(i) for i, x in enumerate(g.j['nodes']) if x.get('name', '').startswith('Tail')) > 0.5
        rows = goat(rows, tail)
        joint = next(i for i, x in enumerate(g.j['nodes']) if x.get('name') == 'Head')
        on = bone(joint) > 0.95
        head = rows[:, on]
        top, nose = head[0][:, 1].max(), head[0][:, 0].max()
        crown = head[0][head[0][:, 1] > top - 0.05].mean(0)
        chin = [nose - 0.13, head[0][head[0][:, 0] > nose - 0.16][:, 1].min() + 0.02, 0]
        extra = np.concatenate([curl(1) + [crown[0], top, 0], curl(-1) + [crown[0], top, 0], beard() + chin])
        n = len(curl(1)) // 3 * 2
        moved = []
        for f in head:
            a, b = head[0].mean(0), f.mean(0)
            u, _, vt = np.linalg.svd((head[0] - a).T @ (f - b))
            d = np.diag([1, 1, np.sign(np.linalg.det(vt.T @ u.T))])
            moved.append((extra - a) @ (vt.T @ d @ u.T).T + b)
        rows = np.concatenate([rows, np.array(moved)], 1)
        coat = linear(np.array([0.93, 0.92, 0.88]))
        dark = linear(np.array([0.16, 0.15, 0.15]))
        mat = np.array(names)
        colour = np.where(np.isin(mat, DARK_ON_GOAT)[:, None], dark, coat)
        colour = np.concatenate([colour, np.tile(dark, (n, 1)), np.tile(linear(np.array([0.86, 0.84, 0.78])), (len(extra) // 3 - n, 1))])

    if name == 'dog':
        # Đen trắng rõ hơn, để từ xa không lẫn với sói.
        light = colour.mean(1, keepdims=True) > 0.15
        colour = np.where(light, np.maximum(colour, 0.62), colour * 0.35)
    if name == 'sheep':
        rows, spans = legs(rows[0], 0.36, 0.42, neck=(0.3, 0.62))
    if name == 'heron':
        rows, spans = legs(rows[0], 0.78, 0.3)
    if name == 'stork':
        # Cò trắng cánh đen tô lại thành diệc xám.
        grey = colour.mean(1, keepdims=True)
        colour = np.where(np.ptp(colour, axis=1, keepdims=True) > 0.25, colour, np.where(grey > 0.35, linear(np.array([0.56, 0.63, 0.7])), linear(np.array([0.2, 0.24, 0.3]))))
    if name in ('sheep', 'heron') or clips:
        for key in ('walk', 'run'):
            if key in spans:
                spans[key][3] = stride(rows, spans[key])
    return weld(rows, np.clip(colour * bright, 0, 1), spans, FAR_TRIANGLES.get(name, 340))


def legs(v, hip, swing, neck=None):
    """Model không có sẵn bước chân: đung đưa từng chân quanh khớp hông, và cúi cổ khi ăn."""
    x, y, z = v.T
    leg = np.clip((hip - y) / (hip * 0.3), 0, 1)
    low = y < hip * 0.7
    four = neck is not None
    mid = (x[low].min() + x[low].max()) / 2
    walk, count = [], 12
    for k in range(count):
        f = v.copy()
        for front in ((True, False) if four else (None,)):
            for side in (1, -1):
                mine = (np.sign(z) == side) & (True if front is None else (x > mid) == front)
                pivot = x[mine & low].mean()
                phase = k / count + (0.5 if (side > 0) != bool(front) else 0)
                a = swing * np.sin(phase * 2 * np.pi) * leg[mine]
                lift = np.maximum(0, np.cos(phase * 2 * np.pi)) * 0.16 * hip * leg[mine]
                dx, dy = x[mine] - pivot, y[mine] - hip
                f[mine, 0] = np.where(leg[mine] > 0, pivot + dx * np.cos(a) - dy * np.sin(a), x[mine])
                f[mine, 1] = np.where(leg[mine] > 0, hip + dx * np.sin(a) + dy * np.cos(a) + lift, y[mine])
        walk.append(f)
    rows, spans = [v], {'idle': [0, 1, 1, 0], 'walk': [1, count, 0.9, 0]}
    if four:
        spans['eat'] = [1 + count, 4, 1.2, 0]
        for k in range(4):
            f = v.copy()
            w = np.clip((x - neck[0]) / 0.16, 0, 1) * (y > hip)
            a = -(0.85 + 0.1 * np.sin(k / 4 * 2 * np.pi)) * w
            dx, dy = x - neck[0], y - neck[1]
            f[:, 0] = np.where(w > 0, neck[0] + dx * np.cos(a) - dy * np.sin(a), x)
            f[:, 1] = np.where(w > 0, neck[1] + dx * np.sin(a) + dy * np.cos(a), y)
            walk.append(f)
    return np.array(rows + walk), spans


def stride(rows, span):
    """Quãng đường một chu kỳ, đo bằng tốc độ bàn chân lùi về sau khi đang chạm đất."""
    at, count, _, _ = span
    f = rows[at:at + count]
    back = []
    for k in range(count):
        a, b = f[k], f[(k + 1) % count]
        down = (a[:, 1] < f[..., 1].min() + 0.06 * np.ptp(f[..., 1])) & (b[:, 0] < a[:, 0])
        back += list((a - b)[down, 0])
    return round(float(np.median(back)) * count, 3) if back else 1


def weld(rows, colour, spans, target):
    n = rows.shape[1]
    paint = np.round(srgb(np.repeat(colour, 3, 0)) * 255).astype(np.uint8)
    key = np.concatenate([np.round(rows[:: max(1, len(rows) // 6)], 4).transpose(1, 0, 2).reshape(n, -1), paint], 1)
    _, first, where = np.unique(key, axis=0, return_index=True, return_inverse=True)
    rows, paint, index = rows[:, first], paint[first], where.reshape(-1)
    rows, paint, far = simplify(rows, paint, index, spans, target)
    return dict(rows=rows, paint=paint, index=index.astype(np.uint16), far=far.astype(np.uint16), clips=spans)


def simplify(rows, paint, index, spans, target):
    """
    Bản rút gọn để vẽ từ xa: lần lượt dồn đỉnh này vào đỉnh kề bên, chọn chỗ ít làm lệch bề mặt nhất
    (sai số bậc hai Garland-Heckbert, cộng trên vài tư thế). Vì chỉ dồn vào đỉnh có sẵn nên dùng
    chung được bảng tư thế với bản đầy đủ.
    """
    looks = [0] + [at + n * k // 4 for at, n, *_ in spans.values() if n > 4 for k in (1, 3)]
    # Đỉnh cùng chỗ mà khác màu được coi là một, để lưới liền mạch qua ranh giới màu.
    _, spot, same = np.unique(np.round(rows[looks], 4).transpose(1, 0, 2).reshape(rows.shape[1], -1), axis=0, return_index=True, return_inverse=True)
    same = same.reshape(-1)
    where = np.concatenate([rows[looks][:, spot], np.ones((len(looks), len(spot), 1))], 2)
    faces = {k: list(t) for k, t in enumerate(same[index].reshape(-1, 3)) if len(set(t)) == 3}
    tint = paint[index].reshape(-1, 3, 3)[:, 0]
    around = [set() for _ in spot]
    quadric = np.zeros((len(spot), len(looks), 4, 4))
    edges = {}
    for k, t in faces.items():
        p = where[:, t, :3]
        n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        area = np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        plane = np.c_[n / area, -np.einsum('ij,ij->i', n / area, p[:, 0])]
        q = np.einsum('ni,nj->nij', plane, plane) * area[:, :, None]
        for i in range(3):
            around[t[i]].add(k)
            quadric[t[i]] += q
            edges.setdefault(frozenset((t[i], t[(i + 1) % 3])), []).append((k, n / area))
    for e, owners in edges.items():
        if len(owners) != 1 or len(e) != 2:
            continue
        # Mép hở: giữ cho khỏi co lại.
        a, b = e
        d = where[:, b, :3] - where[:, a, :3]
        n = np.cross(d, owners[0][1])
        size = np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        plane = np.c_[n / size, -np.einsum('ij,ij->i', n / size, where[:, a, :3])]
        q = np.einsum('ni,nj->nij', plane, plane) * size[:, :, None] ** 2 * 2
        quadric[a] += q
        quadric[b] += q

    stamp = [0] * len(spot)
    heap = []

    def push(a, b):
        for u, v in ((a, b), (b, a)):
            q = quadric[u] + quadric[v]
            far = np.linalg.norm(where[0, u, :3] - where[0, v, :3])
            cost = float(np.einsum('ni,nij,nj->', where[:, v], q, where[:, v])) + 1e-9 * far
            heapq.heappush(heap, (cost, u, v, stamp[u], stamp[v]))

    def ring(u):
        return {x for k in around[u] for x in faces[k]} - {u}

    for e in edges:
        if len(e) == 2:
            push(*e)
    while heap and len(faces) > target:
        _, u, v, su, sv = heapq.heappop(heap)
        if stamp[u] != su or stamp[v] != sv or not around[u] or not around[v]:
            continue
        shared = around[u] & around[v]
        if not shared or len(ring(u) & ring(v)) > len(shared):
            continue
        flips = False
        for k in around[u] - shared:
            t = faces[k]
            old, new = where[0, t, :3], where[0, [v if x == u else x for x in t], :3]
            m, n = np.cross(old[1] - old[0], old[2] - old[0]), np.cross(new[1] - new[0], new[2] - new[0])
            if m @ n < 0.2 * np.linalg.norm(m) * np.linalg.norm(n):
                flips = True
                break
        if flips:
            continue
        for k in shared:
            for x in faces.pop(k):
                around[x].discard(k)
        for k in around[u]:
            faces[k] = [v if x == u else x for x in faces[k]]
            around[v].add(k)
        around[u] = set()
        quadric[v] += quadric[u]
        stamp[u] += 1
        stamp[v] += 1
        for x in ring(v):
            push(v, x)

    # Mỗi góc cần một đỉnh vừa đúng chỗ vừa đúng màu; thiếu thì thêm.
    have = {(same[i], *paint[i]): i for i in range(len(paint))}
    extra, out = [], []
    for k, t in faces.items():
        for x in t:
            key = (x, *tint[k])
            if key not in have:
                have[key] = len(paint) + len(extra)
                extra.append((spot[x], tint[k]))
            out.append(have[key])
    if extra:
        rows = np.concatenate([rows, rows[:, [i for i, _ in extra]]], 1)
        paint = np.concatenate([paint, np.array([c for _, c in extra], np.uint8)])
    return rows, paint, np.array(out)


def pack(models):
    head, blobs, at = {}, [], 0

    def put(a):
        nonlocal at
        raw = a.tobytes()
        raw += b'\0' * (-len(raw) % 4)
        blobs.append(raw)
        at += len(raw)
        return at - len(raw)

    for name, m in models.items():
        low = m['rows'].min((0, 1))
        span = np.ptp(m['rows'], axis=(0, 1))
        q = np.round((m['rows'] - low) / span * 65535).astype(np.uint16)
        head[name] = dict(vertices=q.shape[1], rows=q.shape[0], indices=len(m['index']), low=low.round(5).tolist(), span=span.round(5).tolist(),
                          clips=m['clips'], pose=put(q), paint=put(m['paint']), index=put(m['index']), far=put(m['far']), farIndices=len(m['far']))
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    OUT.write_bytes(struct.pack('<I', len(text)) + text + b''.join(blobs))


def preview(models, path):
    """Ảnh nhìn ngang từng động tác, để kiểm tra hướng quay, màu và bước chân."""
    cell = 230
    names = ['idle', 'walk', 'run', 'eat', 'fly']
    sheet = Image.new('RGB', (cell * 6, cell * len(models)), '#9fb58a')
    d = ImageDraw.Draw(sheet)
    turn = 0.5
    for r, (name, m) in enumerate(models.items()):
        shots = [(c, m['clips'][c][0] + int(f * m['clips'][c][1])) for c in names if c in m['clips'] for f in ((0, 0.5) if c in ('walk', 'run', 'fly') else (0.4,))]
        big = np.ptp(m['rows'], axis=(0, 1)).max()
        for c, (label, row) in enumerate(shots[:6]):
            v = m['rows'][row]
            p = np.c_[v[:, 0] * np.cos(turn) - v[:, 2] * np.sin(turn), v[:, 1], v[:, 0] * np.sin(turn) + v[:, 2] * np.cos(turn)]
            t = m['far' if FAR else 'index'].reshape(-1, 3)
            tri = p[t]
            nor = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            nor /= np.linalg.norm(nor, axis=1, keepdims=True) + 1e-9
            lit = 0.5 + 0.5 * np.clip(nor @ np.array([0.3, 0.8, 0.5]), 0, 1)
            for k in np.argsort(tri[:, :, 2].mean(1)):
                if nor[k, 2] <= 0:
                    continue
                xy = [(c * cell + cell / 2 + q[0] / big * cell * 0.85, (r + 0.88) * cell - q[1] / big * cell * 0.85) for q in tri[k]]
                d.polygon(xy, fill=tuple(int(q * lit[k]) for q in m['paint'][t[k][0]]))
            d.text((c * cell + 6, r * cell + 4), f'{name} {label}', fill='black')
    sheet.save(path)


def fetch(folder):
    folder.mkdir(parents=True, exist_ok=True)
    head = {'x-auth-token': os.environ['POLY_PIZZA_KEY'], 'User-Agent': 'Mozilla/5.0'}
    for name, (ident, *_) in MODELS.items():
        info = json.load(urllib.request.urlopen(urllib.request.Request(f'https://api.poly.pizza/v1.1/model/{ident}', headers=head)))
        raw = urllib.request.urlopen(urllib.request.Request(info['Download'], headers={'User-Agent': 'Mozilla/5.0'})).read()
        (folder / f'{name}.glb').write_bytes(raw)
        print(info['Attribution'])


if __name__ == '__main__':
    folder = Path(sys.argv[2])
    if sys.argv[1] == 'fetch':
        fetch(folder)
    else:
        baked = {name: bake(name, folder / f'{name}.glb') for name in MODELS}
        pack(baked)
        for name, m in baked.items():
            print(name, m['rows'].shape[:2], len(m['index']) // 3, 'tam giác, nhìn xa', len(m['far']) // 3, np.ptp(m['rows'][0], axis=0).round(2), m['clips'])
        print(OUT.stat().st_size // 1024, 'KB')
        if len(sys.argv) > 3:
            preview(baked, sys.argv[3])
