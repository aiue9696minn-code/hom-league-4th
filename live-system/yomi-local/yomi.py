"""雀魂の画面から牌を読む。pip install numpy pillow
tiles(画像のbytes か PIL.Image) -> [{"place": "自分の手牌", "tile": "5p", "name": "五筒", "p": 自信, "quad": 四隅}, ...]
赤五は 0m 0p 0s、字牌は 1z-7z(東南西北白發中)、読めない牌は None。画面は切り抜かずに渡す。1枚1-3秒。"""
import io, json, math, os, sys, hashlib, threading, time
from contextlib import contextmanager
from collections import OrderedDict
import numpy as np
from PIL import Image, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
SURE = 0.8
MAX_SIDE = 2400
MAX_PIXELS = 40000000
NUM, HONOR = ('赤一二三四五六七八九', '東南西北白發中')
_net = None

def name(tile: str) -> str:
    if tile[1] == 'z':
        return HONOR[int(tile[0]) - 1]
    return ('赤五' if tile[0] == '0' else NUM[int(tile[0])]) + {'m': '萬', 'p': '筒', 's': '索'}[tile[1]]

def net():
    global _net
    if _net is None:
        with np.load(os.path.join(HERE, 'net.npz')) as d:
            _net = {k: d[k] for k in d.files}
    return _net

def _conv(x, w, b, stride=1):
    k = w.shape[2]
    x = np.pad(x, ((0, 0), (0, 0), (k // 2,) * 2, (k // 2,) * 2))
    v = np.lib.stride_tricks.sliding_window_view(x, (k, k), axis=(2, 3))[:, :, ::stride, ::stride]
    n, c, h, m = v.shape[:4]
    v = v.transpose(0, 2, 3, 1, 4, 5).reshape(n * h * m, -1)
    return np.maximum(v @ w.reshape(len(w), -1).T + b, 0).reshape(n, h, m, -1).transpose(0, 3, 1, 2)

def _pool(x):
    n, c, h, w = x.shape
    return x.reshape(n, c, h // 2, 2, w // 2, 2).max((3, 5))

def _look_uncached(crops):
    n = net()
    x = np.asarray(crops, np.float32).transpose(0, 3, 1, 2) / 127.5 - 1
    x = _pool(_conv(_conv(x, n['c1w'], n['c1b'], 2), n['c2w'], n['c2b']))
    x = _pool(_conv(x, n['c3w'], n['c3b'])).reshape(len(x), -1)
    z = x @ n['fw'].T + n['fb']
    p = np.exp(z - z.max(1, keepdims=True))
    p /= p.sum(1, keepdims=True)
    return (p.argmax(1), p.max(1), x @ n['ow'].T + n['ob'])

# Keep only bounded exact-input model results in RAM; no full image or
# approximate image matches. Unchanged tile faces need not run the CNN again.
_LOOK_CACHE = OrderedDict()
_LOOK_CACHE_LIMIT = 4096

def _look(crops):
    keys = [hashlib.sha256(np.ascontiguousarray(c, dtype=np.float32)).digest() for c in crops]
    missing = {}
    for key, crop in zip(keys, crops):
        if key not in _LOOK_CACHE and key not in missing:
            missing[key] = crop
    if missing:
        a, p, off = _look_uncached(list(missing.values()))
        for key, label, prob, shift in zip(missing, a, p, off):
            _LOOK_CACHE[key] = (label, prob, shift.copy())
    result = []
    for key in keys:
        result.append(_LOOK_CACHE[key])
        _LOOK_CACHE.move_to_end(key)
    while len(_LOOK_CACHE) > _LOOK_CACHE_LIMIT:
        _LOOK_CACHE.popitem(last=False)
    a, p, off = zip(*result)
    return np.asarray(a), np.asarray(p), np.asarray(off)

# Exact camera-coordinate crops are reused only within one recognition
# request. No pixels are written or retained between frames.
_CROP_LOCAL=threading.local()
@contextmanager
def crop_scope(fast=False):
    if getattr(_CROP_LOCAL,"cache",None) is not None:
        yield
        return
    _CROP_LOCAL.cache=OrderedDict()
    _CROP_LOCAL.images={}
    _CROP_LOCAL.fast=fast
    try:
        yield
    finally:
        _CROP_LOCAL.cache=None
        _CROP_LOCAL.images=None
        _CROP_LOCAL.fast=False

def cut(im, quad):
    cache=getattr(_CROP_LOCAL,"cache",None)
    if cache is None:return _cut_uncached(im,quad)
    key=(id(im),np.asarray(quad,dtype=np.float64).tobytes())
    if key in cache:
        cache.move_to_end(key)
        return cache[key]
    result=_cut_uncached(im,quad)
    _CROP_LOCAL.images[id(im)]=im
    cache[key]=result
    if len(cache)>256:cache.popitem(last=False)
    return result

def _cut_uncached(im, quad):
    w, h, m = (48, 64, 0.1)
    a, b = (w * m / (1 + 2 * m), h * m / (1 + 2 * m))
    A, B = ([], [])
    for (x, y), (u, v) in zip(((a, b), (w - a, b), (w - a, h - b), (a, h - b)), quad):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        B += [u, v]
    c = np.linalg.solve(np.array(A, float), np.array(B, float))
    q = np.asarray(im.transform((w, h), Image.PERSPECTIVE, tuple(c), Image.BILINEAR), np.uint8)
    # 2x2 box reduction on 8-bit RGB. Each sum fits in uint16,
    # and multiplying by 0.25 gives exactly the original float64 mean.
    total=q[::2,::2].astype(np.uint16)
    total+=q[1::2,::2]
    total+=q[::2,1::2]
    total+=q[1::2,1::2]
    return total.astype(np.float64)*.25

def shift(q, du, dv):
    q, o = (np.asarray(q, float), [])
    for u, v in ((du, dv), (1 + du, dv), (1 + du, 1 + dv), (du, 1 + dv)):
        o.append((q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[3] * (1 - u) + q[2] * u) * v)
    return np.array(o)

# Cache fitted results only when the pixels of the complete search region and
# the geometry are exactly identical. No image pixels persist between requests.
_FIT_CACHE=OrderedDict()
_FIT_CACHE_LIMIT=4096
def fit(im, quads):
    quads=[np.asarray(q,float) for q in quads]
    if not getattr(_CROP_LOCAL,"fast",False) or not quads:
        return _fit(im,quads)
    keys=[]
    for q in quads:
        lo=q.min(0); hi=q.max(0); span=hi-lo
        # fit() moves up to 0.4 tile width/height; the crop also includes
        # a 10% border. Extra margin covers bilinear sampling at edges.
        a=np.floor(lo-span*.8-4).astype(int)
        b=np.ceil(hi+span*.8+4).astype(int)
        box=(max(0,int(a[0])),max(0,int(a[1])),min(im.width,int(b[0])),min(im.height,int(b[1])))
        if box[2]<=box[0] or box[3]<=box[1]:
            keys.append(None);continue
        pixels=im.crop(box).tobytes()
        keys.append((im.size,box,q.tobytes(),hashlib.sha256(pixels).digest()))
    missing=[i for i,key in enumerate(keys) if key is None or key not in _FIT_CACHE]
    fresh=dict(zip(missing,_fit(im,[quads[i] for i in missing]))) if missing else {}
    out=[]
    for i,key in enumerate(keys):
        value=fresh[i] if i in fresh else _FIT_CACHE[key]
        if key is not None:
            _FIT_CACHE[key]=(value[0],value[1],value[2].copy())
            _FIT_CACHE.move_to_end(key)
        out.append((value[0],value[1],value[2].copy()))
    while len(_FIT_CACHE)>_FIT_CACHE_LIMIT:_FIT_CACHE.popitem(last=False)
    return out

def _fit(im, quads):
    names, quads = (net()['labels'], [np.asarray(q, float) for q in quads])
    if not quads:
        return []
    k, p, off = _look([cut(im, q) for q in quads])
    out = [(str(names[a]), float(b), q) for a, b, q in zip(k, p, quads)]
    near = [i for i, t in enumerate(out) if t[0] != 'none' and t[1] > 0.25]
    if near:
        moved = [shift(quads[i], *-np.clip(off[i], -0.4, 0.4)) for i in near]
        k, p, off = _look([cut(im, q) for q in moved])
        for i, a, b, q, d in zip(near, k, p, moved, off):
            out[i] = (str(names[a]), float(b), shift(q, *-np.clip(d, -0.15, 0.15)))
    return out

def box_face(x, y, w, h):
    return [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]

def box_quad(x, y, w, h):
    return box_face(x, y + h * 0.185, w, h * 0.815)

def classify(im, boxes):
    return [(t, p) for t, p, _ in fit(im, [box_quad(*b) for b in boxes])]

def _runs(line, gap):
    at = np.flatnonzero(line)
    if not len(at):
        return []
    cut = np.flatnonzero(np.diff(at) > gap + 1)
    return list(zip(at[np.r_[0, cut + 1]], at[np.r_[cut, len(at) - 1]] + 1))

def find_hand(im):
    a = np.asarray(im).astype(np.int16)
    low, high = (a.min(2), a.max(2))
    white = (low > 175) & (high - low < 30)
    lit = (high >= 165) & (high - low >= 30) & (low >= 0.58 * high)
    red = a[..., 0] > a[..., 2]

    def sure(boxes):
        return sum((p if t != 'none' and p >= SURE else -1 for t, p in classify(im, boxes))) if boxes else 0
    row = find_row(im, white)
    if len(row) == 14:
        return row
    hands = [(row, grow(im, row))]
    for more in (lit & red, lit & ~red):
        if more[len(more) // 2:].mean() > 0.001:
            row = find_row(im, white | more)
            hands.append((row, grow(im, row)))
    return max(hands, key=lambda h: (round(sure(h[1])), len(h[0])))[1]

def find_row(im, white):
    H, W = white.shape
    gap = max(3, W // 300)
    runs = [(y, int(x0), int(x1)) for y in range(H // 2, H, 2) for x0, x1 in _runs(white[y], gap) if x1 - x0 > W * 0.035]
    rows = []
    for y, x0, x1 in runs:
        same = next((r for r in rows if abs(r[0] - x0) <= gap and abs(r[1] - x1) <= gap), None)
        if same:
            same[2].append(y)
        else:
            rows.append([x0, x1, [y]])
    best, best_score = ([], 0)
    for x0, x1, ys in sorted(rows, key=lambda r: r[0] - r[1])[:12]:
        near = [y for y, a0, _ in runs if abs(a0 - x0) <= gap]
        y = ys[-1]
        for n in range(14, 0, -1):
            w = (x1 - x0) / n
            if not W * 0.015 < w < W * 0.11:
                continue
            face = [v for v in near if abs(v - y) < w * 1.6]
            low = max(face) + 2
            if not w * 1.1 < low - min(face) < w * 1.75:
                continue
            for h in (w * 1.59, w * 1.5):
                for end in (low, low + h * 0.03):
                    above = round(end - h * 1.06)
                    if above < 0 or white[above, x0:x1].mean() > 0.3:
                        continue
                    boxes = [(x0 + i * w, end - h, w, h) for i in range(n)]
                    right = [r for r in _runs(white[y], gap) if x1 + w * 0.15 < r[0] < x1 + w * 0.7 and 0.8 < (r[1] - r[0]) / w < 1.2]
                    if right:
                        boxes.append((right[0][0], end - h, w, h))
                    got = classify(im, boxes)
                    score = sum((p if t != 'none' and p >= SURE else -1 for t, p in got))
                    if score > best_score:
                        best, best_score = (boxes, score)
    return best

def grow(im, boxes):
    boxes = list(boxes)
    if not boxes:
        return boxes

    def ok(x, sure=0.9):
        if x < -w * 0.05 or x + w > im.width + w * 0.05:
            return False
        t, p = classify(im, [(x, y, w, h)])[0]
        if t == 'none' or p < sure:
            return False
        x0, x1 = (round(max(0, x + w * 0.2)), round(x + w * 0.8))
        over = np.asarray(im.crop((x0, round(y - h * 0.09), x1, round(y - h * 0.05)))).min(2).mean()
        return t != '5z' or over < 150
    _, y, w, h = boxes[-1]
    drawn = [boxes.pop()] if len(boxes) > 1 and boxes[-1][0] - boxes[-2][0] > w * 1.1 else []
    while len(boxes) < 13 and ok(boxes[0][0] - w):
        boxes.insert(0, (boxes[0][0] - w, y, w, h))
    while not drawn and len(boxes) < 13 and ok(boxes[-1][0] + w):
        boxes.append((boxes[-1][0] + w, y, w, h))
    if not drawn and len(boxes) % 3 == 1:
        x = boxes[-1][0]
        drawn = next(([(x + w * (1 + gap), y, w, h)] for gap in (0.33, 0.25, 0.42, 0.5) if ok(x + w * (1 + gap))), [])
    return boxes + drawn

def load(data: bytes):
    im = Image.open(io.BytesIO(data))
    if im.width * im.height > MAX_PIXELS:
        raise ValueError('too large')
    im = ImageOps.exif_transpose(im).convert('RGB')
    im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    return im

def read(im):
    boxes = find_hand(im)
    if not boxes:
        return []
    return [(b, t if t != 'none' and p >= SURE else None, p) for b, (t, p) in zip(boxes, classify(im, boxes))]
TW, TH, TT = (0.0308085, 0.0406315, 0.0209855)
FW, FH = (0.0298, 0.0394)
CAM_Y, CAM_Z, CAM_A, FOV = (0.846, 0.882, math.radians(47), math.radians(28))
S = 0.7071068
RIVER = (((0.0834, 0.011, 0.133), (1, 0, 0, 0)), ((-0.124, 0.011, 0.0884), (S, 0, S, 0)), ((-0.0808, 0.012, -0.112), (0, 0, 1, 0)), ((0.128, 0.011, -0.074), (S, 0, -S, 0)))
HAND = (None, ((-0.388, 0.02, 0.2594), (0, S, 0, S)), ((-0.2358, 0.02, -0.344), (0, 0, 0, 1)), ((0.388, 0.02, -0.246), (0, -S, 0, S)))
MELD = (((-0.375, 0.011, 0.377), (1, 0, 0, 0)), ((-0.3817, 0.011, -0.3424), (S, 0, S, 0)), ((0.3732, 0.011, -0.33), (0, 0, 1, 0)), ((0.379, 0.011, 0.3583), (S, 0, -S, 0)))
NORTH = (((-0.2357, 0.011, 0.277), (1, 0, 0, 0)), ((-0.2832, 0.011, -0.163), (S, 0, S, 0)), ((0.275, 0.011, -0.258), (0, 0, 1, 0)), ((0.2951, 0.011, 0.256), (S, 0, -S, 0)))
SEAT = ('自分', '下家', '対面', '上家')

def rotate(q, v):
    u, w, v = (np.array(q[:3], float), q[3], np.array(v, float))
    t = 2 * np.cross(u, v)
    return v + w * t + np.cross(u, t)

def world(frame, v):
    p = rotate(frame[1], v) + np.array(frame[0])
    return np.array([-p[0], p[1], p[2]])

def direction(frame, v):
    p = rotate(frame[1], v)
    return np.array([-p[0], p[1], p[2]])

class Table:

    def __init__(self, im, scale, cx, top):
        self.im = im
        self.s, self.cx, self.top = (scale, cx, top)
        self.moves = []
        self.meld_metadata = {}
        self.river_metadata = {}
        self.f = 540 / math.tan(FOV / 2)

    def screen(self, p):
        x, y, z = (p[0], p[1] - CAM_Y, p[2] - CAM_Z)
        c, s = (math.cos(CAM_A), math.sin(CAM_A))
        up, back = (y * c - z * s, y * s + z * c)
        return (self.cx + x / -back * self.f * self.s, self.top + (540 - up / -back * self.f) * self.s)

    def face(self, centre, right, down):
        c = np.array(centre, float)
        c[1] += TT / 2
        r, d = (np.array(right) * FW / 2, np.array(down) * FH / 2)
        return [self.screen(c + a * r + b * d) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    def read(self, quads):
        out = []
        for before, (t, p, q) in zip(quads, fit(self.im, quads)):
            out.append((None, 0.0, np.asarray(before, float)) if t == 'none' else (t, p, q))
            if t != 'none' and p >= 0.9:
                self.moves.append((np.mean(np.array(before), 0), q.mean(0)))
        return out

    def best(self, options):
        got = self.read([q for _, q in options])
        return max(((p, tag, t, q) for (tag, _), (t, p, q) in zip(options, got)), key=lambda r: r[0])

def river(tb, k, n_max=30, deadline=None):
    f, out, x, y = (RIVER[k], [], 0.0, 0.0)
    right, down = (direction(f, (-1, 0, 0)), direction(f, (0, 0, -1)))

    def look(x, y):
        up = tb.face(world(f, (-x, 0, -y)), right, down)
        side = tb.face(world(f, (-(x + (TH - TW) / 2), 0, -y)), -down, right)
        choices = tb.read([up, side])
        turned = max(range(2), key=lambda i: choices[i][1])
        t, p, q = choices[turned]
        confirmed = bool(turned and p >= .90 and p - choices[0][1] >= .12)
        way = np.array(tb.screen(world(f, (-x - TW, 0, -y)))) - tb.screen(world(f, (-x, 0, -y)))
        moved = np.mean(np.array(q) - (side if turned else up), 0) @ way / (way @ way) * TW
        return (p, turned, t, q, moved, confirmed)
    while len(out) < n_max:
        if deadline is not None and time.perf_counter()>=deadline:
            tb.partial_rivers=True
            break
        p, turned, t, q, moved, confirmed = look(x, y)
        if p < 0.5:
            last = len(out) % 6 == 5 and len(out) < 12
            if (look(0.0, y + TH * 1.05) if last else look(x + TW * 1.02, y))[0] < 0.8:
                break
            t, moved, turned = (None, 0.0, 0)
        out.append((t, p, q))
        if confirmed and t is not None: tb.river_metadata[id(q)] = {'riichiDiscard': True}
        x += moved + (TH if turned else TW) + 0.012 * TW
        if len(out) % 6 == 0 and len(out) <= 12:
            x, y = (0.0, y + TH * 1.05)
    return out

def hand(tb, k):
    f, out = (HAND[k], [])
    right, down = (direction(f, (1, 0, 0)), direction(f, (0, 0, -1)))
    # Batch the normal positions, but only retain the positions the original
    # walk would visit. This reduces many single-tile CNN calls.
    quads = [tb.face(world(f, (TW * i * 1.01, (TT - TH) / 2, (TH + TT) / 2)), right, down) for i in range(14)]
    normal = fit(tb.im, quads)
    for i, (t, p, q) in enumerate(normal):
        if t != 'none' and p >= .9:
            tb.moves.append((np.mean(np.array(quads[i]), 0), q.mean(0)))
        if t != 'none' and p >= .6:
            out.append((t, p, q))
            continue
        at = world(f, (TW * (i + .5) * 1.01, (TT - TH) / 2, (TH + TT) / 2))
        t, p, q = tb.read([tb.face(at, right, down)])[0]
        if p >= .6:
            out.append((t, p, q))
        break
    return out

def recover_top_hand(tb, groups, deadline=None):
    # For a closed top hand, an early low-confidence tile must not hide the
    # rest of the row. Only retry a short, non-empty hand with no detected melds.
    idx = next((i for i, (place, _) in enumerate(groups) if place == '対面の手牌'), None)
    if idx is None or not 0 < len(groups[idx][1]) < 13:
        return
    if any(g for place, g in groups if place in ('対面の鳴き', '対面の北')):
        return
    f = HAND[2]
    right, down = direction(f, (1, 0, 0)), direction(f, (0, 0, -1))
    # A transitional animation may expose just one or two cards. On a
    # full-sized image, avoid 225 shifted CNN crops if most expected faces
    # are physically absent. The low-resolution recovery is unchanged.
    if tb.s>=.50:
        pale=0
        for i in range(13):
            at=world(f,(TW*i*1.01,(TT-TH)/2,(TH+TT)/2))
            a=cut(tb.im,tb.face(at,right,down))[3:29,2:22]
            hi,lo=a.max(2),a.min(2)
            pale+=int(((hi>145)&(lo/np.maximum(hi,1)>.48)).mean()>=.25)
        if pale<5:return

    def look(i):
        at = world(f, (TW * i * 1.01, (TT - TH) / 2, (TH + TT) / 2))
        q = np.asarray(tb.face(at, right, down))
        opts = [q + np.array([dx, dy]) * tb.s
                for dx in (0, -2, 2) for dy in ((0, -3, 3) if deadline is not None else (0, -3, 3, -6, 6))]
        found = [(t, p, moved) for t, p, moved in fit(tb.im, opts) if t != 'none']
        if not found:
            return (None, 0.0, q)
        return max(found, key=lambda r: r[1])

    got = []
    for i in range(13):
        if deadline is not None and time.perf_counter()>=deadline:return
        got.append(look(i))
    # In small captures the face pattern may be unreadable even though the
    # physical row is clearly visible. Keep those slots unknown rather than
    # discarding the entire recovered row. Require evidence of all 13 faces.
    strong = sum(p >= SURE for _, p, _ in got)
    likely = sum(p >= .6 for _, p, _ in got)
    bright = sum((cut(tb.im, q).min(2) > 140).mean() >= .40 for _, _, q in got)
    if not (likely >= 12 and strong >= 10) and not (bright == 13 and likely >= 10 and strong >= 8):
        return
    earlier = groups[idx][1]
    # Keep the original reliable recognitions; reject inconsistent retry results.
    for i, (t, p, q) in enumerate(earlier):
        if p >= SURE:
            if got[i][1] >= SURE and got[i][0] != t:
                return
            got[i] = (t, p, q)
    # A drawn tile may be separated by a gap. Include even an uncertain
    # candidate so downstream wait calculation doesn't treat 14 as 13.
    extra = max((look(13), look(13.5)), key=lambda r: r[1])
    if extra[1] >= .6:
        got.append(extra)
    groups[idx] = (groups[idx][0], got)


def recover_small_hands(tb, groups, deadline=None):
    if tb.s > .50:
        return
    for k in (1,2,3):
        if deadline is not None and time.perf_counter()>=deadline:return
        idx=next((i for i,(place,_) in enumerate(groups) if place==SEAT[k]+'の手牌'),None)
        if idx is None:continue
        earlier=groups[idx][1]
        if len(earlier)>=13:continue
        f=HAND[k]
        right,down=direction(f,(1,0,0)),direction(f,(0,0,-1))
        quads=[np.asarray(tb.face(world(f,(TW*i*1.01,(TT-TH)/2,(TH+TT)/2)),right,down))
               for i in range(14)]
        # A face is pale even if a highlighted/red tile's symbol is unreadable.
        # Use the central region of the expected quadrilateral, not CNN confidence.
        def face_present(q):
            a=cut(tb.im,q)[4:28,3:21]
            low,high=a.min(2),a.max(2)
            return ((high>155)&(low/np.maximum(high,1)>.55)).mean()>=.42
        present=[face_present(q) for q in quads]
        n=next((i for i,v in enumerate(present) if not v),14)
        # Require continuous row with at least seven faces and legal concealed count,
        # and a dark gap after the row. Uncertain short meld hands are not guessed.
        if n not in (7,8,10,11,13,14) or n<=len(earlier):continue
        if any(present[n+1:]):continue
        groups_meld=next((g for place,g in groups if place==SEAT[k]+'の鳴き'),[])
        if n in (7,8,10,11) and len(groups_meld)<3:continue
        # Fit several consistent whole-row offsets; use only the best global fit.
        candidates=[]
        for dx,dy in ((0,0),(-1,0),(1,0),(0,-1),(0,1),(-1,-1),(1,1)):
            if deadline is not None and time.perf_counter()>=deadline:return
            shifted=[q+np.array([dx,dy])*max(.7,tb.s*3) for q in quads[:n]]
            got=fit(tb.im,shifted)
            score=sum(p for t,p,_ in got if t!='none' and p>=SURE)
            candidates.append((score,got))
        got=max(candidates,key=lambda v:v[0])[1]
        # Only publish labels supported by several distinct offsets.
        # If there is no classification corroboration, retain unknown slots only
        # when a separate detected meld corroborates the shortened hand length.
        strong=sum(t!='none' and p>=SURE for t,p,_ in got)
        if strong<max(3,n//3) and not (n in (10,11) and len(groups_meld)==3):continue
        for i,(t,p,q) in enumerate(got):
            votes=sum(rs[i][0]==t and rs[i][1]>=SURE for _,rs in candidates)
            if t=='none' or p<SURE or votes<4:got[i]=(None,min(p,.64),q)
        # Strong original identifications stay unchanged; never replace them with guesses.
        for i,(t,p,q) in enumerate(earlier):
            if p>=SURE and t:
                got[i]=(t,p,q)
        got=[(t if t and t!='none' and p>=SURE else None,p if t and t!='none' else 0.0,q) for t,p,q in got]
        groups[idx]=(groups[idx][0],got)

def window_content(im):
    # Remove a uniform Windows/scrcpy title bar without changing x coordinates.
    a=np.asarray(im)[:max(1,min(100,round(im.height*.16))),im.width//8:im.width*7//8]
    bright=((a.min(2)>205)&((a.max(2)-a.min(2))<30)).mean(1)
    offset=0
    if len(bright)>=8 and bright[:3].mean()>=.65:
        cut_at=next((i for i in range(3,len(bright)-3) if max(bright[i:i+3])<.35),0)
        if max(8,im.height*.025)<=cut_at<=im.height*.14 and bright[:cut_at].mean()>=.70:
            im=im.crop((0,cut_at,im.width,im.height))
            offset=cut_at
    # Scrcpy may add matching, nearly uniform dark letterbox bars. Detect both
    # ends independently; never trim a single dark band from actual gameplay.
    # The small extra tolerance accommodates screenshot/video compression.
    edge=max(6,round(im.height*.16))
    pix=np.asarray(im)
    x0,x1=im.width//8,im.width*7//8
    def bar(rows):
        flat=rows[:,x0:x1].reshape(len(rows),-1).astype(np.float32)
        mean=flat.mean(1)
        sd=flat.std(1)
        if mean[0]>60 or sd[0]>6:return 0
        good=(mean<=60)&(sd<=6)&(np.abs(mean-mean[0])<=9)
        n=next((i for i,v in enumerate(good) if not v),len(good))
        return n if 4<=n<len(good) else 0
    top=bar(pix[:edge])
    bottom=bar(pix[-edge:][::-1])
    if top and bottom and abs(top-bottom)<=max(5,.35*max(top,bottom)):
        im=im.crop((0,top,im.width,im.height-bottom))
        offset+=top
    return im,offset

def orange_back(im,quad):
    a=cut(im,quad)[4:28,3:21]
    r,g,b=a.transpose(2,0,1)
    return ((r>190)&(g>80)&(g<200)&(b<110)&(r-g>45)&(g-b>40)).mean()>=.78

def melds(tb, frame):
    right, down = (direction(frame, (-1, 0, 0)), direction(frame, (0, 0, -1)))
    x, out, m = (0.0, [], 1.02)

    def look(x):
        up = tb.face(world(frame, (x + TW * m / 2, 0, 0)), right, down)
        side = tb.face(world(frame, (x + TH * m / 2, 0, -(TH - TW) / 2)), -down, right)
        if orange_back(tb.im,up):
            return (1.0,0,'back',np.asarray(up,float),False)
        choices=tb.read([up,side])
        # Preserve exactly the former best-confidence classifier choice.
        idx=max(range(2),key=lambda i:choices[i][1])
        t,p,q=choices[idx]
        return p,idx,t,q,bool(idx==1 and p>=.90 and p-choices[0][1]>=.12)
    while len(out) < 20:
        p, turned, t, q, confirmed_turn = look(x)
        if p < 0.6:
            step = next((n for n in (1, 2) if look(x + n * TW * m)[0] >= 0.8), None)
            if step is None:
                break
            x += step * TW * m
            continue
        out.append((t, 0.0 if t=='back' else p, q))
        if confirmed_turn:tb.meld_metadata[id(q)]={'calledSideways':True}
        if turned:
            lower=t
            at = world(frame, (x + TH * m / 2, 0, -(TH - TW) / 2 * m + TW * m))
            t, p, q = tb.read([tb.face(at, -down, right)])[0]
            if p >= 0.8:
                out.append((t, p, q))
                base=lambda t:'5'+t[1] if t and t.startswith('0') else t
                # A matching tile above a reliably sideways base is an added-kan candidate.
                if confirmed_turn and p>=.90 and base(t)==base(lower):
                    tb.meld_metadata[id(q)]={'calledSideways':True,'stackedCalled':True}
        x += (TH if turned else TW) * m
    return out

def flat(tb, x0, x1, y, w, h, step):

    def quad(x):
        return box_face(x, y, w * tb.s, h * tb.s)
    found = []
    for t, p, q in tb.read([quad(x) for x in np.arange(x0, x1 + 1, w * 0.45 * tb.s)]):
        x = q[:, 0].mean()
        if t and p >= 0.6 and (abs(q[:, 1].mean() - y - h * tb.s / 2) < h * 0.3 * tb.s):
            same = next((i for i, f in enumerate(found) if abs(f[2][:, 0].mean() - x) < w * 0.5 * tb.s), None)
            if same is None:
                found.append((t, p, q))
            elif p > found[same][1]:
                found[same] = (t, p, q)
    found.sort(key=lambda f: f[2][:, 0].mean())
    rows = []
    for f in found:
        if rows and abs((f[2][:, 0].mean() - rows[-1][-1][2][:, 0].mean()) / tb.s / step - 1) < 0.12:
            rows[-1].append(f)
        else:
            rows.append([f])
    rows = [r for r in rows if any((p >= SURE for _, p, _ in r))]
    return max(rows, key=lambda r: sum((p for _, p, _ in r)), default=[])

def read_dora(tb,left,right):
    # Normal detection remains unchanged. Retry only an empty/borderline row
    # using nearby y coordinates, and do not override a confident tile.
    ys={tb.top,max(0.0,tb.top) and 0.0}
    first=max((flat(tb,left,right,y+46*tb.s,54,79,56) for y in ys),key=lambda g:sum(p for _,p,_ in g))
    def pale(q):
        a=cut(tb.im,q)[3:29,2:22]
        return not orange_back(tb.im,q) and (a.min(2)>150).mean()>=.38
    if first and all(p>=SURE for _,p,_ in first):
        # A missing trailing indicator can be recognized only if its expected
        # physical face is pale, not the orange back, and two shifted crops
        # independently agree. Do not scan outside the five slots.
        while len(first)<5:
            expected=np.asarray(first[-1][2])+np.array([56*tb.s,0])
            if not pale(expected):break
            options=[expected+np.array([dx*tb.s,dy*tb.s]) for dx,dy in ((0,0),(-3,-4),(3,4))]
            read=tb.read(options)
            agreed=[(t,p,q) for t,p,q in read if t and p>=.90 and pale(q) and abs(q[:,0].mean()-expected[:,0].mean())<12*tb.s and sum(u==t and v>=.90 for u,v,_ in read)>=2]
            if not agreed:break
            first.append(max(agreed,key=lambda r:r[1]))
        return first
    candidates=[]
    for y in sorted(ys):
        for shift_y in (-7,7):
            row=flat(tb,left,right,y+(46+shift_y)*tb.s,54,79,56)
            if row and len(row)<=5 and all(p>=.90 and pale(q) for _,p,q in row):
                candidates.append(row)
    if not candidates:return first
    # Two independent positions must agree on the same row; confidence alone
    # does not establish a new indicator.
    def key(row):return tuple(t for t,_,_ in row)
    agreed=[row for row in candidates if sum(key(other)==key(row) for other in candidates)>=2]
    if not agreed:return first
    alternative=max(agreed,key=lambda row:sum(p for _,p,_ in row))
    if any(p>=SURE and not any(t==u and abs(q[:,0].mean()-v[:,0].mean())<27*tb.s for u,_,v in alternative) for t,p,q in first):return first
    return alternative if sum(p for _,p,_ in alternative)>sum(p for _,p,_ in first) else first

def closed_dora_tail(tb,left,row):
    """Positive visual evidence of a shorter, fully visible indicator row.
    Require the actual first slot, evenly spaced known faces, and every
    remaining slot visibly orange-backed; absence alone is not evidence.
    """
    if not 1<=len(row)<=4 or any(not t or t in ('none','back') or p<.9 for t,p,_ in row):return False
    if tb.s<=0:return False
    centers=[float(np.asarray(q).mean(0)[0]) for _,_,q in row]
    if abs((centers[0]-left)/tb.s-100)>18:return False
    if any(abs((b-a)/tb.s-56)>10 for a,b in zip(centers,centers[1:])):return False
    last=np.asarray(row[-1][2])
    return all(orange_back(tb.im,last+np.array([56*tb.s*i,0])) for i in range(1,6-len(row)))

def own_hand(tb):

    def at(x):
        return box_quad(tb.cx + x * tb.s, tb.top + 921 * tb.s, 94.5 * tb.s, 151 * tb.s)
    row = tb.read([at(-738.4 + 94.86 * i) for i in range(14)])
    ok = [t is not None and p >= 0.6 for t, p, _ in row]
    n = next((i for i in range(14) if not ok[i] and (not any(ok[i + 1:i + 2]))), 14)
    if not n:
        return []
    drawn = tb.read([at(-738.4 + 94.86 * n + 29.8)])[0] if n % 3 == 1 else (None, 0.0, None)
    return row[:n] + ([drawn] if drawn[1] >= 0.6 else [])

def settle(im, s, cx, top):
    for _ in range(2):
        tb = Table(im, s, cx, top)
        for k in range(4):
            river(tb, k, 6)
            if HAND[k]:
                hand(tb, k)
        if len(tb.moves) < 2:
            break
        a, b = (np.array([m[0] for m in tb.moves]), np.array([m[1] for m in tb.moves]))
        ca, cb = (a.mean(0), b.mean(0))
        spread = ((a - ca) ** 2).sum()
        k = ((a - ca) * (b - cb)).sum() / spread if spread > (200 * s) ** 2 else 1.0
        k = min(max(k, 0.97), 1.03)
        cx, top, s = (cb[0] + k * (cx - ca[0]), cb[1] + k * (top - ca[1]), s * k)
    return (s, cx, top)

def table_groups(tb, deadline=None):
    if deadline is not None:
        # Complete all four hands/melds before expensive river scans.
        hands={k:hand(tb,k) for k in range(4) if HAND[k]}
        calls={k:melds(tb,MELD[k]) for k in range(4)}
        groups=[]
        for k in range(4):
            groups.append((SEAT[k]+'の河',river(tb,k,deadline=deadline)))
            if HAND[k]:groups.append((SEAT[k]+'の手牌',hands[k]))
            groups.append((SEAT[k]+'の鳴き',calls[k]))
        return groups
    groups = []
    for k in range(4):
        groups.append((SEAT[k] + 'の河', river(tb, k)))
        if HAND[k]:
            groups.append((SEAT[k] + 'の手牌', hand(tb, k)))
        groups.append((SEAT[k] + 'の鳴き', melds(tb, MELD[k])))
        # Four-player spectator mode: no three-player north extraction.
    return groups

def sure(groups):
    return sum((p for _, g in groups for t, p, _ in g if t and p >= SURE))

def four(tiles):
    out = list(tiles)
    seen = [i for i, t in enumerate(out) if t[1] and (not t[0].endswith('待ち'))]
    base = lambda t: '5' + t[1] if t[0] == '0' else t
    for red in ('0m','0p','0s'):
        same = sorted((i for i in seen if out[i][1] == red), key=lambda i: -out[i][2])
        for i in same[1:]:
            out[i] = (out[i][0], None, *out[i][2:])
    seen = [i for i in seen if out[i][1]]
    for tile in {base(out[i][1]) for i in seen}:
        same = sorted((i for i in seen if base(out[i][1]) == tile), key=lambda i: -out[i][2])
        for i in same[4:]:
            out[i] = (out[i][0], None, *out[i][2:])
    return out

def read_table(im, profile=None, fast=False):
    scan_start=time.perf_counter()
    s = min(im.height / 1080, im.width / 1920)
    tb = Table(im, s, im.width / 2, (im.height - 1080 * s) / 2)
    deadline=scan_start+3.5 if fast else None
    own, groups = (own_hand(tb), table_groups(tb,deadline))
    if profile is not None:profile["scanMs"]=round((time.perf_counter()-scan_start)*1000)
    recover_start=time.perf_counter()
    if (deadline is None or time.perf_counter()<deadline) and sum((p >= SURE for _, p, _ in own)) < max(1, len(own) - 1):
        boxes = read(im)
        if boxes:
            x, y, w, h = boxes[0][0]
            row = [b for b, _, _ in boxes]
            row = row[:-1] if len(row) % 3 == 2 else row
            z = (row[-1][0] + row[-1][2] - x) / len(row) / 94.6
            other = Table(im, *settle(im, z, x + 737 * z, y + h - 1072 * z))
            again = table_groups(other,deadline)
            if sure(again) > sure(groups) or not sure(groups):
                tb, groups, s = (other, again, other.s)
            own = [(t, p, box_quad(*b)) for b, t, p in boxes]
    recover_top_hand(tb, groups,deadline)
    recover_small_hands(tb, groups,deadline)
    if profile is not None:profile["recoveryMs"]=round((time.perf_counter()-recover_start)*1000)
    dora_start=time.perf_counter()
    out = [('自分の手牌', t if p >= SURE else None, p, q, {}) for t, p, q in own]
    left, right = (max(0.0, tb.cx - 1280 * s), min(im.width, tb.cx + 1280 * s))
    dora = read_dora(tb,left,left+460*s)
    tail_closed=closed_dora_tail(tb,left,dora)
    groups.append(('ドラ表示', dora))
    if profile is not None:
        profile["doraMs"]=round((time.perf_counter()-dora_start)*1000)
        profile["partialCounts"]=bool(getattr(tb,"partial_rivers",False))
    # Waits are calculated from recognized hands, not the truncated game label.
    for place, got in groups:
        i=0
        while i<len(got):
            if place.endswith('鳴き') and i+4<=len(got):
                a,b,c,d=got[i:i+4]
                base=lambda t:'5'+t[1] if t and t.startswith('0') else t
                if a[0]=='back' and d[0]=='back' and b[0] and c[0] and b[0]!='back' and base(b[0])==base(c[0]) and min(b[1],c[1])>=.9:
                    tag=place+':'+str(i)
                    for j,(t,p,q) in enumerate((a,b,c,d)):
                        hidden=j in (0,3)
                        out.append((place,base(b[0]) if hidden else t,min(b[1],c[1]) if hidden else p,q,{'kanGroup':tag,'concealedBack':hidden,'inferred':hidden}))
                    i+=4
                    continue
            t,p,q=got[i]
            meta={'concealedBack':True} if t=='back' else tb.meld_metadata.get(id(q),{}) if place.endswith('鳴き') else tb.river_metadata.get(id(q),{}) if place.endswith('河') else {}
            if place=='ドラ表示' and i==len(got)-1 and tail_closed:meta={**meta,'doraTailClosed':True}
            out.append((place,t if t!='back' and p>=SURE else None,p,q,meta))
            i+=1
    return four(out)

def prepare(data):
    if isinstance(data, Image.Image):
        im=ImageOps.exif_transpose(data).convert('RGB')
    else:
        with Image.open(io.BytesIO(data)) as original:
            if original.width*original.height>MAX_PIXELS:raise ValueError('too large')
            im=ImageOps.exif_transpose(original).convert('RGB')
    full=im.width
    im.thumbnail((MAX_SIDE,MAX_SIDE),Image.LANCZOS)
    return im,full

def tiles_prepared(im,full,content=None,offset=None,profile=None,fast=False):
    if content is None:content,offset=window_content(im)
    k=full/im.width
    return [{'place': place, 'tile': t, 'name': name(t) if t else None, 'p': round(float(p), 3), 'quad': ((np.array(q)+np.array([0,offset])) * k).round(1).tolist(), **meta} for place,t,p,q,meta in read_table(content,profile,fast)]

def tiles(data):
    im,full=prepare(data)
    return tiles_prepared(im,full)
if __name__ == '__main__':
    for path in sys.argv[1:]:
        with open(path, 'rb') as f:
            print(json.dumps(tiles(f.read()), ensure_ascii=False))
