"""Builds every Lottie animation into public/lottie/. Run: python3 design/lottie/build.py

The scenes mirror the Rive sources in design/rive/ (same coordinates, colours and timing), so
the Lottie files are the free, splash-free versions of the same animations.
"""

import copy
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

import orbit  # noqa: E402
from lottie_kit import (K, Anim, Node, Timeline, Trim, comp, ellipse, fill, lingrad, path, rect, shape,  # noqa: E402
                        stroke, tangent, write)

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "lottie")
L, H = "linear", "hold"
EASE = (0.42, 0, 0.58, 1)
OUT_EASE = (0, 0, 0.3, 1)
GREY = "8C877E"
INDIGO = "56677A"
MARIGOLD = "F2A516"


def c(*pairs, last=L):
    return orbit.c(*pairs)


# ---------------- Loader ----------------
def loader():
    def line(y, x2, color):
        t = Trim(0, 0)
        return shape(f"Line{y}", path([(40, y), (x2, y)]), t, stroke(color, 6)), t

    l1, t1 = line(58, 120, "FF" + GREY)
    l2, t2 = line(80, 120, "FF" + GREY)
    l3, t3 = line(102, 96, "FF" + MARIGOLD)
    ink = Node("Ink", [l1, l2, l3])
    dot = shape("Dot", ellipse(12, 12), fill("FF" + INDIGO), x=40, y=58)
    halo = shape("DotHalo", ellipse(22, 22), fill("55" + INDIGO), x=40, y=58, op=0.35)
    rules = shape("Rules", path([(40, 58), (120, 58)]), path([(40, 80), (120, 80)]), path([(40, 102), (120, 102)]),
                  stroke("2E" + GREY, 6))
    t1.end = Anim([(0, 0, EASE), (24, 1, H), (112, 0, H), (120, 0, H)])
    t2.end = Anim([(0, 0, H), (32, 0, EASE), (56, 1, H), (112, 0, H), (120, 0, H)])
    t3.end = Anim([(0, 0, H), (64, 0, EASE), (84, 1, H), (112, 0, H), (120, 0, H)])
    ink.op = Anim([(0, 1, H), (96, 1, L), (112, 0, H), (113, 1, H)])
    xs = Anim([(0, 40, EASE), (24, 120, EASE), (32, 40, EASE), (56, 120, EASE), (64, 40, EASE), (84, 96, H), (112, 40, H)])
    ys = Anim([(0, 58, H), (24, 58, EASE), (32, 80, H), (56, 80, EASE), (64, 102, H), (112, 58, H)])
    for d in (dot, halo):
        d.x, d.y = xs, ys
    dot.op = Anim([(0, 1, H), (96, 1, L), (112, 0, L), (120, 1, H)])
    halo.op = Anim([(0, 0.35, H), (96, 0.35, L), (112, 0, L), (120, 0.35, H)])
    return comp("Loader", 160, 160, 120, [dot, halo, ink, rules])


# ---------------- Success ----------------
def success():
    trim = Trim(0, 0)
    check = shape("Check", path([(-17, 1), (-5, 13), (19, -12)]), trim, stroke("FFFFFFFF", 7))
    disc = shape("Disc", ellipse(76, 76), lingrad(0, -38, 0, 38, [(0, "1A8A63"), (1, "11704F")]), s=0)
    ring = shape("Ring", ellipse(76, 76), stroke("FF1A8A63", 3), op=0)
    rays = []
    for (x1, y1, x2, y2) in [(0, -50, 0, -60), (0, 50, 0, 60), (50, 0, 60, 0), (-50, 0, -60, 0),
                             (36, -36, 43, -43), (-36, -36, -43, -43), (36, 36, 43, 43), (-36, 36, -43, 43)]:
        rays.append(path([(x1, y1), (x2, y2)]))
    burst = Node("Burst", [shape("Rays", *rays, stroke("FF" + MARIGOLD, 4))], op=0)
    pop = (0.34, 1.56, 0.64, 1)
    disc.sx = disc.sy = Anim([(0, 0, pop), (16, 1, L), (42, 1, L)])
    trim.end = Anim([(0, 0, H), (10, 0, OUT_EASE), (30, 1, L), (42, 1, L)])
    ring.op = Anim([(0, 0, H), (12, 0.6, L), (36, 0, L), (42, 0, L)])
    ring.sx = ring.sy = Anim([(0, 1, H), (12, 1, OUT_EASE), (36, 1.45, L), (42, 1.45, L)])
    burst.op = Anim([(0, 0, H), (14, 1, L), (30, 1, L), (42, 0, L)])
    burst.sx = burst.sy = Anim([(0, 0.8, H), (14, 0.8, OUT_EASE), (38, 1.12, L), (42, 1.12, L)])
    badge = Node("Badge", [check, disc, ring, burst], x=80, y=80)
    return comp("Success", 160, 160, 42, [badge])


# ---------------- Theme toggle icon ----------------
def theme_toggle():
    """32x32 icon. Frame 0: moon (shown in light mode). Frame 15: sun (shown in dark mode)."""
    rays = []
    for i in range(8):
        import math
        a = i * math.pi / 4
        rays.append(path([(9.5 * math.cos(a), 9.5 * math.sin(a)), (12.5 * math.cos(a), 12.5 * math.sin(a))]))
    ray_node = Node("Rays", [shape("RayShape", *rays, stroke("FFF5B43C", 2))], s=0, op=0)
    disc = shape("Disc", ellipse(13, 13), fill(Anim([(0, "1B2733", OUT_EASE), (15, "F5B43C", L)])))
    # The crescent: a circle in the page colour can't be used (unknown background), so the
    # moon is drawn as a real crescent path that morphs to a full disc.
    knob = Node("Knob", [ray_node, disc], x=16, y=16, rot=-0.5)
    ray_node.sx = ray_node.sy = Anim([(0, 0.4, H), (5, 0.4, OUT_EASE), (15, 1, L)])
    ray_node.op = Anim([(0, 0, H), (5, 0, L), (15, 1, L)])
    knob.rot = Anim([(0, -0.5, OUT_EASE), (15, 0, L)])
    disc.sx = disc.sy = Anim([(0, 1.35, OUT_EASE), (15, 1, L)])
    return comp("ThemeToggle", 32, 32, 15, [knob]), disc


def theme_toggle_json():
    data, _ = theme_toggle()
    # Cut the moon's bite with a subtracted mask whose circle slides off as the sun appears.
    import math

    def circle(cx, cy, r):
        k = 0.5523 * r
        return {"i": [[0, k], [-k, 0], [0, -k], [k, 0]], "o": [[0, -k], [k, 0], [0, k], [-k, 0]],
                "v": [[cx - r, cy], [cx, cy - r], [cx + r, cy], [cx, cy + r]], "c": True}

    layer = data["layers"][0]
    # One frame past the morph, so frame 15 (the sun, held in dark mode) is inside the animation.
    data["op"] = layer["op"] = 16
    layer["hasMask"] = True
    layer["masksProperties"] = [
        {"inv": False, "mode": "a", "o": {"a": 0, "k": 100}, "x": {"a": 0, "k": 0}, "nm": "All",
         "pt": {"a": 0, "k": {"i": [[0, 0]] * 4, "o": [[0, 0]] * 4, "v": [[0, 0], [32, 0], [32, 32], [0, 32]], "c": True}}},
        {"inv": False, "mode": "s", "o": {"a": 0, "k": 100}, "x": {"a": 0, "k": 0}, "nm": "Bite",
         "pt": {"a": 1, "k": [
             {"t": 0, "s": [circle(21, 11, 7.5)], "o": {"x": [0], "y": [0]}, "i": {"x": [0.3], "y": [1]}},
             {"t": 15, "s": [circle(31, 1, 7.5)]}]}},
    ]
    return data


# ---------------- Empty states ----------------
PAPER = "FFFBFAF8"


def empty_documents():
    front = Node("FrontSheet", [
        shape("Seal", ellipse(16, 16), fill("FF" + MARIGOLD), x=22, y=-36),
        shape("Lines", rect(44, 5, 2.5, -8, -12), rect(60, 5, 2.5, 0, 0), rect(60, 5, 2.5, 0, 12),
              rect(40, 5, 2.5, -10, 24), fill("80" + GREY)),
        shape("Title", rect(32, 7, 3.5), fill("FF" + INDIGO), x=-14, y=-34),
        shape("Paper", rect(80, 100, 9), stroke("66" + GREY, 1.5), fill(PAPER)),
    ], x=128, y=84, rot=0.06)
    back = Node("BackSheet", [shape("Paper", rect(80, 100, 9), stroke("4D" + GREY, 1.5), fill("FFECE9E2"))],
                x=106, y=92, rot=-0.14)
    sh = shape("Shadow", ellipse(120, 10), fill("1F0D151D"), x=120, y=154)
    front.y = K((0, 84), (90, 78), (180, 84, L))
    front.rot = K((0, 0.06), (90, 0.09), (180, 0.06, L))
    back.rot = K((0, -0.14), (90, -0.18), (180, -0.14, L))
    sh.sx = K((0, 1), (90, 0.92), (180, 1, L))
    return comp("EmptyDocuments", 240, 180, 180, [front, back, sh])


def empty_people():
    centre = Node("Centre", [shape("Head", ellipse(34, 34), fill("FF" + INDIGO), y=-18),
                             shape("Body", rect(60, 40, 20), fill("FF" + INDIGO), y=26)], x=120, y=84)
    left = Node("Left", [shape("Head", ellipse(26, 26), fill("B3" + GREY), y=-14),
                         shape("Body", rect(46, 32, 16), fill("B3" + GREY), y=20)], x=66, y=96)

    def dashed(color, w):
        st = stroke(color, w, cap="butt")
        st.data["d"] = [{"n": "d", "nm": "dash", "v": {"a": 0, "k": 4}}, {"n": "g", "nm": "gap", "v": {"a": 0, "k": 3}},
                        {"n": "o", "nm": "offset", "v": {"a": 0, "k": 0}}]
        return st

    seat = Node("Seat", [
        shape("Plus", path([(-6, 0), (6, 0)]), path([(0, -6), (0, 6)]), stroke("FF" + MARIGOLD, 2.5), y=-14),
        shape("Ring", ellipse(26, 26), dashed("FF" + MARIGOLD, 2), y=-14),
        shape("Body", rect(46, 32, 16), dashed("99" + MARIGOLD, 2), y=20),
    ], x=174, y=96)
    sh = shape("Shadow", ellipse(170, 10), fill("1F0D151D"), x=120, y=140)
    centre.y = K((0, 84), (75, 79), (150, 84, L))
    left.y = K((0, 93), (45, 96), (120, 92), (150, 93, L))
    seat.sx = seat.sy = K((0, 1), (75, 1.05), (150, 1, L))
    return comp("EmptyPeople", 240, 180, 150, [centre, left, seat, sh])


def empty_ledger():
    def bar(x, color, keys):
        b = shape("Bar", rect(14, 40, 3, oy=1), fill(color), x=x, y=36)
        b.sy = keys
        return b

    card = Node("Card", [
        bar(22, "FF" + MARIGOLD, K((0, 0.5), (100, 0.9), (180, 0.5, L))),
        bar(2, "FF" + INDIGO, K((0, 0.7), (60, 0.45), (140, 0.8), (180, 0.7, L))),
        bar(-18, "99" + GREY, K((0, 0.35), (90, 0.6), (180, 0.35, L))),
        shape("Rules", rect(120, 1.5, 0, 0, -14), rect(120, 1.5, 0, 0, 8), rect(120, 1.5, 0, 0, 36), fill("40" + GREY)),
        shape("Header", rect(50, 7, 3.5, -30, -34), rect(24, 7, 3.5, 40, -34), fill("99" + GREY)),
        shape("Paper", rect(150, 100, 12), stroke("66" + GREY, 1.5), fill(PAPER)),
    ], x=120, y=88)
    card.y = K((0, 88), (90, 84), (180, 88, L))
    sh = shape("Shadow", ellipse(150, 10), fill("1F0D151D"), x=120, y=152)
    return comp("EmptyLedger", 240, 180, 180, [card, sh])


def empty_search():
    mag = Node("Magnifier", [
        shape("Handle", path([(19, 19), (36, 36)]), stroke("FF" + INDIGO, 8)),
        shape("Rim", ellipse(44, 44), stroke("FF" + INDIGO, 6)),
        shape("Glass", ellipse(40, 40), fill("33FFFFFF")),
        shape("Glint", ellipse(12, 5), fill("99FFFFFF"), x=-8, y=-8, rot=-0.8),
    ], x=136, y=78)
    lst = Node("List", [shape("Rows", *[rect(96, 14, 7, 0, y) for y in (-30, -6, 18, 42)], fill("40" + GREY))],
               x=110, y=90)
    sh = shape("Shadow", ellipse(120, 8), fill("1A0D151D"), x=122, y=160)
    mag.x = K((0, 136), (105, 92), (210, 136, L))
    mag.y = K((0, 78), (52, 66), (105, 80), (158, 96), (210, 78, L))
    mag.rot = K((0, 0), (105, -0.12), (210, 0, L))
    return comp("EmptySearch", 240, 180, 210, [mag, lst, sh])


# ---------------- Hero ----------------
def hero():
    W = "FFFFFFFF"
    edge = stroke("40" + GREY, 1.5)

    def card(x, chip, value_w, value_c):
        value = shape("Value", rect(value_w, 20, 6, ox=0), fill(value_c), x=-75, y=2, sx=0)
        node = Node("Card", [
            shape("Chip", rect(46, 16, 8), fill(chip), x=55, y=32),
            value,
            shape("Label", rect(60, 8, 4), fill("80" + GREY), x=-45, y=-32),
            shape("Paper", rect(190, 110, 14), edge, fill(W)),
        ], x=x, y=215)
        return node, value

    c1, v1 = card(455, "2E1B2733", 118, "FF1B2733")
    c2, v2 = card(675, "2E1B2733", 96, "FF3C4752")
    c3, v3 = card(895, "33" + MARIGOLD, 104, "FF" + MARIGOLD)

    segs = []
    donut_items = []
    for nm, col, start in [("Founders", "FF1B2733", 0), ("Investors", "FF" + MARIGOLD, 0.465),
                           ("Esop", "FF9AA3AD", 0.745), ("Other", "FFB9B3A8", 0.905)]:
        t = Trim(start, start)
        donut_items.append(shape(nm, ellipse(150, 150), t, stroke(col, 26, cap="butt")))
        segs.append(t)
    donut_items.append(shape("Track", ellipse(150, 150), stroke("1F" + GREY, 26, cap="butt")))
    cap = Node("CapCard", [
        Node("Donut", donut_items, y=10, rot=-1.5707964),
        shape("CapLabel", rect(90, 9, 4.5, -70, -128), rect(44, 10, 5, 0, 4), rect(30, 7, 3.5, 0, 22), fill("80" + GREY)),
        shape("CapPaper", rect(280, 310, 16), edge, fill(W)),
    ], x=500, y=455)

    bars = []
    for x, h_, col in [(-56, 60, "FF9AA3AD"), (-28, 92, "FF9AA3AD"), (0, 76, "FF9AA3AD"), (28, 124, "FF1B2733"),
                       (56, 164, "FF" + MARIGOLD)]:
        bars.append(shape("Bar", rect(18, h_, 4, oy=1), fill(col), x=x, y=110, sy=0))
    barcard = Node("BarCard", bars + [
        shape("BarLabel", rect(80, 9, 4.5, -30, -128), rect(140, 1.5, 0, 0, 111), fill("80" + GREY)),
        shape("BarPaper", rect(180, 310, 16), edge, fill(W)),
    ], x=745, y=455)

    sig_trim = Trim(0, 0)
    stamp = Node("Stamp", [
        shape("StampCheck", path([(-11, 0), (-3, 8), (12, -8)]), stroke("FF" + MARIGOLD, 5)),
        shape("StampRing", ellipse(58, 58), stroke("FF" + MARIGOLD, 4)),
        shape("StampTint", ellipse(58, 58), fill("1F" + MARIGOLD)),
    ], x=40, y=64, rot=-0.2)
    doc = Node("Doc", [
        stamp,
        shape("Signature", path([(-36, 6), (-18, -8, (-8, 0), (8, 0)), (-2, 6, (-8, 0), (8, 0)),
                                 (14, -6, (-8, 0), (8, 0)), (30, 2)]), sig_trim, stroke("FF1B2733", 3), x=-30, y=70),
        shape("DocLines", rect(112, 7, 3.5, -6, -46), rect(112, 7, 3.5, -6, -30), rect(84, 7, 3.5, -20, -14),
              rect(112, 7, 3.5, -6, 2), rect(72, 7, 3.5, -26, 18), fill("59" + GREY)),
        shape("DocTitle", rect(72, 10, 5), fill("FF1B2733"), x=-26, y=-72),
        shape("DocPaper", rect(160, 210, 12), stroke("59" + GREY, 1.5), fill(W)),
        shape("DocShadow", rect(160, 210, 12), fill("140D151D"), x=4, y=8),
    ], x=930, y=470, rot=0.05)

    frame = Node("Frame", [
        shape("Nav", rect(100, 12, 6, 260, 180), rect(84, 12, 6, 252, 248), rect(92, 12, 6, 256, 282),
              rect(76, 12, 6, 248, 316), fill("59" + GREY)),
        shape("NavActive", rect(100, 12, 6), fill("FF1B2733"), x=260, y=214),
        shape("Sidebar", rect(140, 470, 14), fill("FFF3F1EC"), x=260, y=390),
        shape("Dots", ellipse(10, 10, 190, 124), ellipse(10, 10, 208, 124), ellipse(10, 10, 226, 124), fill("66" + GREY)),
        shape("Search", rect(260, 20, 10), fill("FFF3F1EC"), x=600, y=124),
        shape("Window", rect(880, 540, 22), stroke("4D" + GREY, 1.5), fill("FFFBFAF8"), x=600, y=370),
        shape("WindowShadow", rect(880, 540, 22), fill("0F0D151D"), x=606, y=384),
    ])
    dash = Node("Dashboard", [doc, c1, c2, c3, cap, barcard, frame])

    def rise(node, a, y0, y1, fade=18, move=24):
        node.op = Anim([(0, 0, H), (a, 0, L), (a + fade, 1, H), (360, 1, H)])
        node.y = Anim([(0, y0, H), (a, y0, OUT_EASE), (a + move, y1, H), (360, y1, H)])

    dash.op = Anim([(0, 0, EASE), (20, 1, H), (320, 1, EASE), (350, 0, H), (360, 0, H)])
    frame.y = Anim([(0, 16, OUT_EASE), (24, 0, H), (360, 0, H)])
    rise(c1, 18, 245, 215)
    rise(c2, 26, 245, 215)
    rise(c3, 34, 245, 215)
    rise(cap, 40, 490, 455, 20, 26)
    rise(barcard, 48, 490, 455, 20, 26)
    count = (0.2, 0, 0.1, 1)
    for v, a in [(v1, 44), (v2, 52), (v3, 60)]:
        v.sx = Anim([(0, 0, H), (a, 0, count), (a + 66, 1, H), (360, 1, H)])
    for t, (a, b, s, e) in zip(segs, [(66, 110, 0, 0.455), (100, 130, 0.465, 0.735), (120, 142, 0.745, 0.895),
                                       (134, 150, 0.905, 0.995)]):
        t.end = Anim([(0, s, H), (a, s, EASE), (b, e, H), (360, e, H)])
    for bnode, a in zip(bars, (76, 82, 88, 94, 100)):
        bnode.sy = Anim([(0, 0, H), (a, 0, count), (a + 30 + (4 if a == 100 else 0), 1, H), (360, 1, H)])
    doc.op = Anim([(0, 0, H), (140, 0, L), (160, 1, H), (360, 1, H)])
    doc.y = Anim([(0, 540, H), (140, 540, OUT_EASE), (172, 470, H), (360, 470, H)])
    doc.rot = Anim([(0, 0.14, H), (140, 0.14, OUT_EASE), (172, 0.05, H), (360, 0.05, H)])
    sig_trim.end = Anim([(0, 0, H), (176, 0, EASE), (206, 1, H), (360, 1, H)])
    stamp.op = Anim([(0, 0, H), (214, 0, L), (220, 1, H), (360, 1, H)])
    stamp.sx = stamp.sy = Anim([(0, 2, H), (214, 2, (0.6, 0, 1, 1)), (224, 0.92, EASE), (232, 1, H), (360, 1, H)])

    # Orbit waving in the corner: the wave pose as a precomp, repeated every 60 frames.
    wave, _ = orbit.build(["wave"])
    asset = {"id": "orbit_wave", "nm": "OrbitWave", "fr": 60, "layers": wave["layers"]}
    s = 0.38
    orbit_layers = []
    for i in range(6):
        orbit_layers.append({
            "ddd": 0, "ind": i + 1, "ty": 0, "nm": f"Orbit{i}", "refId": "orbit_wave", "sr": 1,
            "ks": {"o": {"a": 0, "k": 100}, "r": {"a": 0, "k": 0}, "p": {"a": 0, "k": [1002, 488, 0]},
                   "a": {"a": 0, "k": [0, 0, 0]}, "s": {"a": 0, "k": [s * 100, s * 100, 100]}},
            "ao": 0, "w": 512, "h": 512, "ip": i * 60, "op": (i + 1) * 60, "st": i * 60, "bm": 0,
        })
    return comp("Hero", 1200, 720, 360, [dash], assets=[asset], layers_extra=orbit_layers)


def main():
    os.makedirs(OUT, exist_ok=True)
    orb, markers = orbit.build()
    files = {
        "orbit.json": orb,
        "loader.json": loader(),
        "success.json": success(),
        "theme-toggle.json": theme_toggle_json(),
        "empty-documents.json": empty_documents(),
        "empty-people.json": empty_people(),
        "empty-ledger.json": empty_ledger(),
        "empty-search.json": empty_search(),
        "hero.json": hero(),
    }
    for name, data in files.items():
        write(data, os.path.join(OUT, name))
        print(f"{name:22s} {os.path.getsize(os.path.join(OUT, name)) / 1024:6.1f} KB")
    print("orbit markers:", [(m[0], m[1], m[2]) for m in markers])


if __name__ == "__main__":
    main()
