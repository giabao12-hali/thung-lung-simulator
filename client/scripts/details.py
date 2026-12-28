"""
Gói đá, bụi cây, hoa, dương xỉ, nấm và lau sậy của Stylized Nature MegaKit (Quaternius, CC0)
thành src/scene/details.bin. Màu lấy sẵn từ ảnh vào từng đỉnh nên game không phải tải ảnh nào thêm.

    python scripts/details.py <thư mục đã giải nén>       (tải ở đâu: xem trees.py)
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from models import simplify
from trees import OUT, load, pieces

# Tên file, bề đo (x = rộng, y = cao) và cỡ trong game, số tam giác (hoặc số tấm lá của bụi)
DETAILS = {
    'rock1': ('Rock_Medium_1', 'x', 1.5, 130),
    'rock2': ('Rock_Medium_2', 'x', 1.5, 110),
    'rock3': ('Rock_Medium_3', 'x', 1.5, 150),
    'stone1': ('Pebble_Round_3', 'x', 0.55, 50),
    'stone2': ('Pebble_Square_1', 'x', 0.5, 45),
    'bush': ('Bush_Common', 'x', 1.0, 110),
    'bloom': ('Bush_Common_Flowers', 'x', 1.0, 110),
    'fern': ('Fern_1', 'x', 1.15, 130),
    'poppy': ('Flower_3_Single', 'y', 0.78, 90),
    'lupin': ('Flower_4_Single', 'y', 0.85, 170),
    'mushroom': ('Mushroom_Common', 'y', 0.34, 170),
    'reed': ('Grass_Common_Tall', 'y', 1.35, 90),
}
FILES = {'Rocks': 'Rocks_Diffuse', 'PathRocks': 'PathRocks_Diffuse', 'Leaves': 'Leaves', 'Flowers': 'Flowers', 'Mushrooms': 'Mushrooms', 'Grass': 'Grass'}
# Phần nào đổi màu theo cỏ hay theo lá của mùa: 0 = giữ màu gốc, 0,5 = theo cỏ, 1 = theo lá
TINT = {'Leaves': 0.5, 'Grass': 0.5}


def paint(folder, material, uv):
    im = np.asarray(Image.open(folder / 'Textures' / f'{FILES[material]}.png').convert('RGBA')).astype(float) / 255
    out = np.zeros((len(uv), 3))
    left = np.ones(len(uv), bool)
    # Đỉnh hay nằm trên phần trong suốt ở mép ảnh, nên lấy màu của phần có hình gần đó nhất.
    for size in (256, 128, 64, 32, 16, 1):
        step = im.shape[0] // size
        block = im[: size * step, : size * step].reshape(size, step, size, step, 4)
        weight = block[..., 3].sum((1, 3))
        colour = (block[..., :3] * block[..., 3:]).sum((1, 3)) / np.maximum(weight, 1e-6)[..., None]
        at = np.minimum((uv % 1 * size).astype(int), size - 1)
        good = left & (weight[at[:, 1], at[:, 0]] > 0.3 * step * step)
        out[good] = colour[at[good, 1], at[good, 0]]
        left &= ~good
    return out * 255


def bake(folder, key):
    name, axis, size, target = DETAILS[key]
    parts = list(load(folder, name))
    every = np.concatenate([p[1] for p in parts])
    k = size / (np.ptp(every[:, 0]) if axis == 'x' else every[:, 1].max())
    verts, index, total = [], [], 0
    whole = sum(len(p[5]) for p in parts if 'Tree' not in p[0])
    for material, pos, nor, uv, _, idx in parts:
        if 'Tree' in material:
            # Bụi cây: chọn các tấm lá rải đều, phóng to cho kín.
            sheets = pieces(pos, idx)
            middle = np.array([pos[np.unique(t)].mean(0) for t in sheets])
            order = [0]
            gap = np.linalg.norm(middle - middle[0], axis=1)
            while len(order) < target:
                order.append(int(np.argmax(gap)))
                gap = np.minimum(gap, np.linalg.norm(middle - middle[order[-1]], axis=1))
            grow = min(1.9, (len(sheets) / target) ** 0.5)
            low, high = pos[:, 1].min(), pos[:, 1].max()
            for s in order:
                used, local = np.unique(sheets[s], return_inverse=True)
                p = middle[s] + (pos[used] - middle[s]) * grow
                u = uv[used] - np.floor(uv[used].min(0) + 1e-4)
                shade = 110 + 145 * np.clip((p[:, 1] - low) / (high - low), 0, 1)
                verts.append(np.c_[p, nor[used], np.tile(shade[:, None], (1, 3)), np.full(len(used), 255), u * 255, np.full(len(used), 255)])
                index.append(local.ravel() + total)
                total += len(used)
            continue
        colour = paint(folder, material, uv)
        used, local = np.unique(idx, return_inverse=True)
        goal = max(12, int((60 if 'Bush' in name else target) * len(idx) / whole))
        _, _, low = simplify(pos[used][None], np.zeros((len(used), 3), np.uint8), local.ravel(), {}, goal)
        used = used[low]
        used, local = np.unique(used, return_inverse=True)
        verts.append(np.c_[pos[used], nor[used], colour[used], np.full(len(used), TINT.get(material, 0) * 255), np.zeros((len(used), 3))])
        index.append(local.ravel() + total)
        total += len(used)
    v = np.concatenate(verts)
    v[:, :3] *= k
    return v, np.concatenate(index)


def main(folder):
    head, blobs, at = {}, [], 0

    def put(a):
        nonlocal at
        raw = a.tobytes()
        raw += b'\0' * (-len(raw) % 4)
        blobs.append(raw)
        at += len(raw)
        return at - len(raw)

    for key in DETAILS:
        v, index = bake(folder, key)
        n = v[:, 3:6] / (np.linalg.norm(v[:, 3:6], axis=1, keepdims=True) + 1e-9)
        byte = lambda a: np.clip(np.round(a), 0, 255).astype(np.uint8)
        head[key] = dict(
            vertices=len(v), indices=len(index), position=put(v[:, :3].astype(np.float32)),
            normal=put(np.c_[np.round(n * 127), np.zeros(len(v))].astype(np.int8)),
            colour=put(byte(v[:, 6:10])), look=put(byte(np.c_[v[:, 10:13], np.zeros(len(v))])), index=put(index.astype(np.uint16)),
        )
        print(key, 'đỉnh', len(v), 'tam giác', len(index) // 3, 'cao', round(float(v[:, 1].max()), 2), 'màu', v[:, 6:9].mean(0).round())
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    (OUT / 'details.bin').write_bytes(struct.pack('<I', len(text)) + text + b''.join(blobs))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main(Path(sys.argv[1]))
