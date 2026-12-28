"""
Gói cây của bộ Stylized Nature MegaKit (Quaternius, CC0) thành hai file nhỏ cho game:
src/scene/trees.bin (hình khối) và src/scene/leaves.png (ba loại lá, mỗi loại một kênh màu).

Tải bản Standard miễn phí ở https://quaternius.itch.io/stylized-nature-megakit rồi giải nén, sau đó:
    python scripts/trees.py <thư mục đã giải nén>
Thân cành được rút gọn thành bản gần và bản xa. Lá là từng tấm rời: tấm đứng đầu danh sách rải đều
khắp tán, nên chỉ vẽ N tấm đầu thì cây vẫn đủ dáng (dùng cho bản nhìn xa, cây non và mùa rụng lá).
Cần: pip install numpy pillow
"""
import json
import struct
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image

from models import TYPES, WIDTH, simplify

OUT = Path(__file__).parent.parent / 'src' / 'scene'
# Tên file, chiều cao trong game, loại lá (kênh trong leaves.png), số tam giác thân bản gần và xa, số tấm lá gần và xa
TREES = {
    'broad1': ('CommonTree_1', 2.35, 0, 420, 70, 400, 95),
    'broad2': ('CommonTree_2', 2.45, 0, 420, 80, 360, 90),
    'broad3': ('CommonTree_3', 2.75, 0, 380, 70, 380, 90),
    'broad4': ('CommonTree_5', 2.3, 0, 380, 70, 360, 85),
    'pine1': ('Pine_2', 2.45, 1, 330, 60, 35, 35),
    'pine2': ('Pine_4', 2.9, 1, 330, 60, 55, 55),
    'pine3': ('Pine_5', 2.65, 1, 200, 50, 53, 53),
    'twisted1': ('TwistedTree_2', 2.6, 2, 560, 110, 460, 110),
    'twisted2': ('TwistedTree_4', 2.55, 2, 560, 110, 460, 110),
    'dead1': ('DeadTree_1', 2.3, 0, 620, 200, 0, 0),
    'dead2': ('DeadTree_4', 2.7, 0, 620, 200, 0, 0),
}
MASKS = ('Leaves_NormalTree_C', 'Leaf_Pine_C', 'Leaves_TwistedTree_C')


def load(folder, name):
    g = json.loads((folder / 'glTF' / f'{name}.gltf').read_text())
    raw = (folder / 'glTF' / g['buffers'][0]['uri']).read_bytes()

    def read(i):
        a = g['accessors'][i]
        at = g['bufferViews'][a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(raw, TYPES[a['componentType']], a['count'] * WIDTH[a['type']], at).reshape(a['count'], -1).astype(float)

    for p in g['meshes'][0]['primitives']:
        a = p['attributes']
        yield (g['materials'][p['material']]['name'], read(a['POSITION']), read(a['NORMAL']), read(a['TEXCOORD_0']), read(a['COLOR_0'])[:, 0] if 'COLOR_0' in a else None, read(p['indices']).ravel().astype(int))


def pieces(pos, index):
    """Tách lưới thành các mảnh rời, trả về các tam giác của từng mảnh."""
    _, spot = np.unique(np.round(pos, 4), axis=0, return_inverse=True)
    spot = spot.ravel()
    root = list(range(spot.max() + 1))

    def find(x):
        while root[x] != x:
            root[x] = root[root[x]]
            x = root[x]
        return x

    tris = index.reshape(-1, 3)
    for a, b, c in spot[tris]:
        root[find(a)] = find(b)
        root[find(b)] = find(c)
    owner = np.array([find(x) for x in spot[tris[:, 0]]])
    return [tris[owner == o] for o in np.unique(owner)]


def wood(pos, nor, shade, index, target):
    """Rút gọn thân cành. Cành nào cũng giữ lại một phần theo độ lớn, cành quá nhỏ thì bỏ."""
    limbs = pieces(pos, index)
    area = np.array([np.linalg.norm(np.cross(pos[t[:, 1]] - pos[t[:, 0]], pos[t[:, 2]] - pos[t[:, 0]]), axis=1).sum() for t in limbs])
    order = np.argsort(-area)[: max(1, target // 14)]
    share = np.sqrt(area[order])
    faces = []
    for k, part in zip(order, share / share.sum()):
        used, local = np.unique(limbs[k], return_inverse=True)
        _, _, low = simplify(pos[used][None], np.zeros((len(used), 3), np.uint8), local.ravel(), {}, max(8, int(target * part)))
        faces.append(used[low])
    return np.concatenate(faces)


def bake(job):
    folder, key = job
    name, height, _, near, distant, cards, few = TREES[key]
    parts = list(load(folder, name))
    top = max(p[1][:, 1].max() for p in parts)
    k = height / top
    verts, index, far = [], [], []
    total = 0
    for material, pos, nor, uv, shade, idx in parts:
        pos = pos * k
        if 'Bark' in material:
            a, b = wood(pos, nor, shade, idx, near), wood(pos, nor, shade, idx, distant)
            used, both = np.unique(np.r_[a, b], return_inverse=True)
            both = both.ravel()
            v = np.c_[pos[used], nor[used], np.zeros((len(used), 2)), pos[used], np.full(len(used), 0.0), shade[used], np.zeros(len(used))]
            index.append(both[: len(a)] + total)
            far.append(both[len(a):] + total)
            verts.append(v)
            total += len(used)
            continue
        sheets = pieces(pos, idx)
        middle = np.array([pos[np.unique(t)].mean(0) for t in sheets])
        crown = middle.mean(0)
        # Chọn lần lượt tấm xa các tấm đã chọn nhất, để N tấm đầu luôn phủ đều tán.
        order = [int(np.argmax(middle[:, 1]))]
        gap = np.linalg.norm(middle - middle[order[0]], axis=1)
        while len(order) < min(cards, len(sheets)):
            order.append(int(np.argmax(gap)))
            gap = np.minimum(gap, np.linalg.norm(middle - middle[order[-1]], axis=1))
        reach = np.abs(pos - crown).max(0)
        for n, s in enumerate(order):
            used, local = np.unique(sheets[s], return_inverse=True)
            p, m = pos[used], middle[s]
            if TREES[key][2] == 1:
                # Cành thông mọc ra từ thân, nên co về phía thân.
                m = p[np.argmin(np.hypot(p[:, 0], p[:, 2]))]
            u = uv[used] - np.floor(uv[used].min(0) + 1e-4)
            deep = np.clip(np.linalg.norm((p - crown) / reach, axis=1), 0, 1)
            under = np.clip((p[:, 1] - crown[1]) / reach[1] * 0.5 + 0.5, 0, 1)
            v = np.c_[p, nor[used], u, np.tile(m, (len(used), 1)), np.full(len(used), n / len(order)), 0.45 + 0.35 * deep + 0.2 * under, np.ones(len(used))]
            verts.append(v)
            index.append(local.ravel() + total)
            if n < few:
                flat = local.ravel()
                if len(flat) > 24:
                    # Cành thông là tấm lá cong nhiều nếp, nhìn xa chỉ cần vài nếp.
                    flat = simplify(p[None], np.zeros((len(used), 3), np.uint8), flat, {}, 8)[2]
                far.append(flat + total)
            total += len(used)
    v = np.concatenate(verts)
    shrink = np.sqrt(len(pieces(parts[1][1], parts[1][5])) / cards) if cards else 1
    return key, v, np.concatenate(index), np.concatenate(far), shrink


def main(folder):
    with Pool(6) as pool:
        baked = pool.map(bake, [(folder, k) for k in TREES], chunksize=1)
    head, blobs, at = {}, [], 0

    def put(a):
        nonlocal at
        raw = a.tobytes()
        raw += b'\0' * (-len(raw) % 4)
        blobs.append(raw)
        at += len(raw)
        return at - len(raw)

    for key, v, index, far, shrink in baked:
        _, _, leaf, _, _, cards, few = TREES[key]
        where = np.r_[v[:, :3], v[:, 8:11]]
        low, span = where.min(0), np.ptp(where, axis=0)
        q = lambda p: np.c_[np.round((p - low) / span * 65535), np.zeros(len(p))].astype(np.uint16)
        n = v[:, 3:6] / (np.linalg.norm(v[:, 3:6], axis=1, keepdims=True) + 1e-9)
        head[key] = dict(
            vertices=len(v), low=low.round(5).tolist(), span=span.round(5).tolist(), leaf=leaf,
            # Vẽ ít tấm hơn bản gốc thì mỗi tấm phải to hơn để tán vẫn kín.
            card=round(float(min(shrink, 1.6)), 3), farCard=round(float(min(shrink * (cards / few) ** 0.5, 2.5)), 3) if few else 1, farShare=round(few / cards, 4) if cards else 1,
            position=put(q(v[:, :3])), centre=put(q(v[:, 8:11])),
            normal=put(np.c_[np.round(n * 127), np.zeros(len(v))].astype(np.int8)),
            # u, v, thứ tự tấm lá, độ sáng, là lá hay gỗ
            look=put(np.c_[np.round(np.clip(v[:, [6, 7, 11, 12]], 0, 1) * 255)].astype(np.uint8)),
            leafy=put(np.round(v[:, 13] * 255).astype(np.uint8)),
            index=put(index.astype(np.uint16)), indices=len(index), far=put(far.astype(np.uint16)), farIndices=len(far),
        )
        print(key, 'đỉnh', len(v), 'tam giác', len(index) // 3, 'xa', len(far) // 3, 'cỡ lá', head[key]['card'], head[key]['farCard'])
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    (OUT / 'trees.bin').write_bytes(struct.pack('<I', len(text)) + text + b''.join(blobs))
    masks = [Image.open(folder / 'Textures' / f'{m}.png').getchannel('A').resize((256, 256), Image.LANCZOS) for m in MASKS]
    Image.merge('RGB', masks).save(OUT / 'leaves.png', optimize=True)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main(Path(sys.argv[1]))
