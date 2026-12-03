"""Tiny helpers for writing Lottie (bodymovin) JSON by hand from Python.

Coordinates, timings and easing mirror the Rive scenes in design/rive/, so both versions match:
first child draws on top, rotations are given in radians, scales as factors, opacity 0..1,
colours as RRGGBB or AARRGGBB hex, time in frames at 60 fps.
"""

import json
import math

EASE = (0.42, 0, 0.58, 1)


class Anim:
    """Keyframes: list of (frame, value, ease). ease is 'hold', 'linear' or (x1, y1, x2, y2)."""

    def __init__(self, kfs):
        self.kfs = sorted(kfs, key=lambda k: k[0])


def K(*kfs):
    return Anim([(k[0], k[1], k[2] if len(k) > 2 else EASE) for k in kfs])


def _vec(v):
    return list(v) if isinstance(v, (list, tuple)) else [v]


def _prop(v, conv=lambda x: x):
    if isinstance(v, Anim) and len(v.kfs) == 1:
        v = v.kfs[0][1]  # a single keyframe is a constant; lottie-web mishandles one-key tracks
    if isinstance(v, Anim):
        out = []
        for i, (t, val, ease) in enumerate(v.kfs):
            s = [round(c, 4) for c in _vec(conv(val))]
            kf = {"t": t, "s": s}
            last = i == len(v.kfs) - 1
            if not last:
                if ease == "hold":
                    kf["h"] = 1
                else:
                    x1, y1, x2, y2 = (0, 0, 1, 1) if ease == "linear" else ease
                    d = len(s)
                    kf["o"] = {"x": [x1] * d, "y": [y1] * d}
                    kf["i"] = {"x": [x2] * d, "y": [y2] * d}
            out.append(kf)
        return {"a": 1, "k": out}
    val = conv(v)
    return {"a": 0, "k": [round(c, 4) for c in val] if isinstance(val, (list, tuple)) else round(val, 4)}


def _merge_xy(a, b, conv):
    """Combine two scalar channels (static or Anim) into one 2D property."""
    if not isinstance(a, Anim) and not isinstance(b, Anim):
        return _prop([a, b], conv)
    frames = sorted({k[0] for ch in (a, b) if isinstance(ch, Anim) for k in ch.kfs})

    def at(ch, f):
        if not isinstance(ch, Anim):
            return ch, None
        prev = None
        for t, v, e in ch.kfs:
            if t == f:
                return v, e
            if t < f:
                prev = (v, e)
        if prev is None:
            return ch.kfs[0][1], ch.kfs[0][2]
        # value between keys: only valid when the other channel's frames line up; hold the last
        return prev[0], prev[1]

    kfs = []
    for f in frames:
        va, ea = at(a, f)
        vb, eb = at(b, f)
        kfs.append((f, [va, vb], ea or eb or EASE))
    return _prop(Anim(kfs), conv)


def hexcolor(h):
    if len(h) == 6:
        a = 1.0
    else:
        a, h = int(h[:2], 16) / 255, h[2:]
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], a


# ---------- tree ----------

class Node:
    """A group (Rive Node or Shape). Keyable attributes: x, y, rot, sx, sy, op."""

    def __init__(self, name, items=(), x=0, y=0, rot=0, sx=1, sy=1, op=1, s=None):
        self.name, self.items = name, list(items)
        self.x, self.y, self.rot, self.op = x, y, rot, op
        self.sx, self.sy = (s, s) if s is not None else (sx, sy)
        self.keys = {}

    def json(self):
        it = [i.json() for i in self.items]
        it.append({
            "ty": "tr",
            "a": _prop([0, 0]),
            "p": {"s": True, "x": _prop(self.x), "y": _prop(self.y)},
            "s": _merge_xy(self.sx, self.sy, lambda v: [c * 100 for c in v]),
            "r": _prop(self.rot, lambda r: math.degrees(r)),
            "o": _prop(self.op, lambda o: o * 100),
            "sk": _prop(0), "sa": _prop(0),
        })
        return {"ty": "gr", "nm": self.name, "it": it}


class Item:
    def __init__(self, data):
        self.data = data

    def json(self):
        return self.data() if callable(self.data) else self.data


def ellipse(w, h, x=0, y=0):
    return Item({"ty": "el", "p": _prop([x, y]), "s": _prop([w, h])})


def rect(w, h, r=0, x=0, y=0, ox=0.5, oy=0.5):
    cx, cy = x + (0.5 - ox) * w, y + (0.5 - oy) * h
    return Item({"ty": "rc", "p": _prop([cx, cy]), "s": _prop([w, h]), "r": _prop(min(r, w / 2, h / 2))})


def path(verts, closed=False):
    """verts: (x, y) for a corner, or (x, y, (in_dx, in_dy), (out_dx, out_dy)) tangents."""
    v, i, o = [], [], []
    for p in verts:
        v.append([p[0], p[1]])
        if len(p) == 4:
            i.append(list(p[2]))
            o.append(list(p[3]))
        else:
            i.append([0, 0])
            o.append([0, 0])
    return Item({"ty": "sh", "ks": {"a": 0, "k": {"i": i, "o": o, "v": v, "c": closed}}})


def tangent(angle, dist):
    return (dist * math.cos(angle), dist * math.sin(angle))


def fill(color):
    if isinstance(color, Anim):
        c = Anim([(t, hexcolor(v)[0] + [1], e) for t, v, e in color.kfs])
        return Item({"ty": "fl", "c": _prop(c), "o": _prop(100), "r": 1})
    rgb, a = hexcolor(color)
    return Item({"ty": "fl", "c": _prop(rgb + [1]), "o": _prop(a * 100), "r": 1})


def stroke(color, w, cap="round", join="round"):
    rgb, a = hexcolor(color)
    return Item({"ty": "st", "c": _prop(rgb + [1]), "o": _prop(a * 100), "w": _prop(w),
                 "lc": {"butt": 1, "round": 2}[cap], "lj": {"miter": 1, "round": 2}[join], "ml": 4})


def _grad(kind, sx, sy, ex, ey, stops):
    k, alphas = [], []
    for pos, col in stops:
        rgb, a = hexcolor(col)
        k += [pos] + rgb
        alphas += [pos, a]
    if any(alphas[1::2][i] < 1 for i in range(len(stops))):
        k += alphas
    return {"t": kind, "s": _prop([sx, sy]), "e": _prop([ex, ey]),
            "g": {"p": len(stops), "k": {"a": 0, "k": [round(c, 4) for c in k]}},
            "h": _prop(0), "a": _prop(0)}


def lingrad(sx, sy, ex, ey, stops):
    return Item({"ty": "gf", "o": _prop(100), "r": 1, **_grad(1, sx, sy, ex, ey, stops)})


def radgrad(sx, sy, ex, ey, stops):
    return Item({"ty": "gf", "o": _prop(100), "r": 1, **_grad(2, sx, sy, ex, ey, stops)})


class Trim(Item):
    def __init__(self, start=0, end=1, offset=0):
        self.start, self.end, self.offset = start, end, offset

    def json(self):
        return {"ty": "tm", "s": _prop(self.start, lambda v: v * 100), "e": _prop(self.end, lambda v: v * 100),
                "o": _prop(self.offset, lambda v: v * 360), "m": 1}


def shape(name, *items, **tr):
    """A Rive Shape: geometry, then trim, then stroke/fill (stroke listed first draws on top)."""
    return Node(name, items, **tr)


# ---------- timeline ----------

class Timeline:
    """Collects keyframes per (node, attr) across several segments laid end to end."""

    def __init__(self):
        self.tracks = {}

    def key(self, node, attr, kfs, offset=0):
        if not isinstance(kfs, list):
            kfs = [(0, kfs, "hold")]
        tr = self.tracks.setdefault((id(node), attr), (node, attr, []))
        for k in kfs:
            tr[2].append((k[0] + offset, k[1], k[2] if len(k) > 2 else EASE))

    def apply(self):
        for node, attr, kfs in self.tracks.values():
            kfs.sort(key=lambda k: k[0])
            if attr == "s":
                node.sx = node.sy = Anim(kfs)
            elif isinstance(node, Trim):
                setattr(node, attr, Anim(kfs))
            else:
                setattr(node, attr, Anim(kfs))


def comp(name, w, h, frames, roots, markers=(), assets=(), layers_extra=()):
    layers = list(layers_extra)
    layers.append({
        "ddd": 0, "ind": len(layers) + 1, "ty": 4, "nm": name, "sr": 1,
        "ks": {"o": _prop(100), "r": _prop(0), "p": _prop([0, 0, 0]), "a": _prop([0, 0, 0]), "s": _prop([100, 100, 100])},
        "ao": 0, "shapes": [r.json() for r in roots], "ip": 0, "op": frames, "st": 0, "bm": 0,
    })
    return {
        "v": "5.7.0", "fr": 60, "ip": 0, "op": frames, "w": w, "h": h, "nm": name, "ddd": 0,
        "assets": list(assets), "layers": layers,
        "markers": [{"tm": t, "cm": n, "dr": d} for n, t, d in markers],
    }


def write(data, path_):
    with open(path_, "w") as f:
        json.dump(data, f, separators=(",", ":"))
