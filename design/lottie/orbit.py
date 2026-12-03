"""Orbit, the mascot: six looping poses laid end to end, one marker per pose."""

from lottie_kit import (K, Node, Timeline, comp, ellipse, fill, lingrad, path, radgrad, rect, shape, stroke,
                        tangent)

BLUE = [(0, "8FD0FF"), (1, "2F86EE")]
LINE = "FFD3DBE6"
L = "linear"


def build_art():
    n = {}

    def hand(side):
        return Node(f"Arm{side}", [
            shape("Hand", ellipse(26, 26), lingrad(0, -13, 0, 13, BLUE), y=40),
            shape("Limb", rect(18, 36, 9), stroke(LINE, 2), fill("F4F7FB"), y=16),
        ], x=64 if side == "R" else -64, y=-28, rot=-0.15 if side == "R" else 0.15)

    n["armR"], n["armL"] = hand("R"), hand("L")

    zpath = [(-7, -7), (7, -7), (-7, 7), (7, 7)]
    n["zzz"] = Node("Zzz", [
        shape("Z1", path(zpath), stroke("FF5BB8F5", 3.5)),
        shape("Z2", path(zpath), stroke("FF5BB8F5", 3.5), x=20, y=-22, s=0.65),
    ], x=96, y=-150, op=0)

    n["eyes"] = Node("Eyes", [
        shape("EyeShine", ellipse(11, 13, -41, -9), ellipse(11, 13, 29, -9), fill("F2FFFFFF")),
        shape("EyeBalls", ellipse(36, 44, -35, 0), ellipse(36, 44, 35, 0),
              lingrad(0, -22, 0, 22, [(0, "B8FBFF"), (1, "3FD8F2")])),
        shape("EyeGlow", ellipse(48, 56, -35, 0), ellipse(48, 56, 35, 0), fill("263FD8F2")),
    ], y=-75)

    smile = path([(-14, -2, (0, 0), tangent(1.0, 10)), (14, -2, tangent(2.1415927, 10), (0, 0))])
    n["mouth"] = Node("Mouth", [shape("Smile", smile, stroke("FF46DDF4", 5))], y=-40)

    n["glow"] = shape("AntennaGlow", ellipse(34, 34), fill("663FD8F2"), y=-182, op=0.4)
    n["head"] = Node("Head", [
        n["zzz"],
        shape("Glare", ellipse(42, 16), fill("38FFFFFF"), x=-46, y=-110, rot=-0.55),
        shape("GlareDot", ellipse(9, 9), fill("30FFFFFF"), x=-70, y=-90),
        n["eyes"],
        n["mouth"],
        shape("Blush", ellipse(20, 11, -56, -48), ellipse(20, 11, 56, -48), fill("B3FFB4C3")),
        shape("Visor", ellipse(174, 130), lingrad(0, -65, 0, 65, [(0, "2E3546"), (1, "0D1018")]), y=-74),
        shape("Shell", ellipse(216, 178), stroke(LINE, 2),
              radgrad(-40, -50, 80, 90, [(0, "FFFFFF"), (0.6, "F3F6FA"), (1, "DCE3EC")]), y=-70),
        shape("Ears", ellipse(24, 48, -107, -72), ellipse(24, 48, 107, -72), lingrad(0, -96, 0, -48, BLUE)),
        shape("AntennaBall", ellipse(17, 17), radgrad(-3, -3, 7, 7, [(0, "E6FEFF"), (1, "3FD8F2")]), y=-182),
        n["glow"],
        shape("AntennaStem", rect(4, 22, 2), fill("B9C4D2"), y=-166),
    ], y=-50)

    n["chest"] = shape("ChestLight", ellipse(12, 12), fill("3FD8F2"), y=-6, op=0.5)
    n["bob"] = Node("Bob", [
        n["armR"], n["armL"], n["head"], n["chest"],
        shape("Body", rect(138, 120, 58), stroke(LINE, 2),
              radgrad(-25, -30, 60, 70, [(0, "FFFFFF"), (0.6, "F1F4F9"), (1, "D8E0EA")])),
        shape("Feet", ellipse(52, 27, -31, 62), ellipse(52, 27, 31, 62), lingrad(0, 49, 0, 76, BLUE)),
    ])
    n["shadow"] = shape("Shadow", ellipse(120, 14), fill("1F0A1A33"), x=256, y=420, s=1.15)
    roots = [Node("Orbit", [n["bob"]], x=256, y=330, s=1.15), n["shadow"]]
    return n, roots


def c(*pairs):
    """Shorthand for eased keyframes: c((0, v), (60, v2), (120, v3)); last one linear."""
    return [(f, v, "linear" if i == len(pairs) - 1 else e[0] if e else (0.42, 0, 0.58, 1))
            for i, (f, v, *e) in enumerate(pairs)]


def blink(at, end, closed=0.1):
    return [(0, 1, L), (at, 1, L), (at + 5, closed, L), (at + 11, 1, L), (end, 1, L)]


# Each pose keys the same parts, so cutting between poses never leaves an arm raised.
POSES = {
    "idle": (120, {
        "bob.y": c((0, 0), (60, -5), (120, 0)),
        "head.rot": c((0, -0.03), (60, 0.03), (120, -0.03)), "head.y": -50,
        "eyes.x": 0, "eyes.y": -75, "eyes.sy": blink(92, 120),
        "mouth.sx": 1, "mouth.sy": 1,
        "armR.rot": c((0, -0.15), (60, -0.24), (120, -0.15)),
        "armL.rot": c((0, 0.15), (60, 0.24), (120, 0.15)),
        "zzz.op": 0, "zzz.y": -150,
        "shadow.sx": c((0, 1.15), (60, 1.07), (120, 1.15)),
    }),
    "wave": (60, {
        "bob.y": c((0, 0), (30, -5), (60, 0)),
        "head.rot": c((0, 0.04), (30, 0.08), (60, 0.04)), "head.y": -50,
        "eyes.x": 4, "eyes.y": -76, "eyes.sy": 0.92,
        "mouth.sx": 1.2, "mouth.sy": 1.3,
        "armR.rot": c((0, -1.95), (15, -2.55), (30, -1.95), (45, -2.55), (60, -1.95)),
        "armL.rot": 0.2,
        "zzz.op": 0, "zzz.y": -150,
        "shadow.sx": c((0, 1.15), (30, 1.07), (60, 1.15)),
    }),
    "point": (90, {
        "bob.y": c((0, 0), (45, -3), (90, 0)),
        "head.rot": 0.09, "head.y": -50,
        "eyes.x": 10, "eyes.y": -75, "eyes.sy": 1,
        "mouth.sx": 1, "mouth.sy": 1,
        "armR.rot": [(0, -1.5, (0, 0, 0.58, 1)), (14, -1.68), (32, -1.5, L), (90, -1.5, L)],
        "armL.rot": 0.2,
        "zzz.op": 0, "zzz.y": -150,
        "shadow.sx": 1.15,
    }),
    "think": (150, {
        "bob.y": c((0, 0), (75, -3), (150, 0)),
        "head.rot": c((0, -0.1), (75, -0.15), (150, -0.1)), "head.y": -50,
        "eyes.x": c((0, 8), (75, 13), (150, 8)), "eyes.y": -82, "eyes.sy": blink(110, 150),
        "mouth.sx": 0.55, "mouth.sy": 0.35,
        "armR.rot": -0.15,
        "armL.rot": c((0, -2.05), (75, -2.2), (150, -2.05)),
        "zzz.op": 0, "zzz.y": -150,
        "shadow.sx": 1.15,
    }),
    "cheer": (50, {
        "bob.y": [(0, 0, (0, 0, 0.4, 1)), (18, -24, (0.6, 0, 1, 1)), (36, 0, L), (50, 0, L)],
        "head.rot": c((0, -0.06), (25, 0.06), (50, -0.06)), "head.y": -50,
        "eyes.x": 0, "eyes.y": -77, "eyes.sy": 0.85,
        "mouth.sx": 1.5, "mouth.sy": 1.7,
        "armR.rot": c((0, -2.75), (25, -2.35), (50, -2.75)),
        "armL.rot": c((0, 2.75), (25, 2.35), (50, 2.75)),
        "zzz.op": 0, "zzz.y": -150,
        "shadow.sx": [(0, 1.15, (0, 0, 0.4, 1)), (18, 0.8, (0.6, 0, 1, 1)), (36, 1.15, L), (50, 1.15, L)],
    }),
    "sleep": (180, {
        "bob.y": c((0, 0), (90, 2), (180, 0)),
        "head.rot": 0.13, "head.y": c((0, -50), (90, -45), (180, -50)),
        "eyes.x": 0, "eyes.y": -70, "eyes.sy": 0.08,
        "mouth.sx": 0.5, "mouth.sy": 0.4,
        "armR.rot": -0.04, "armL.rot": 0.04,
        "zzz.op": [(0, 0, L), (40, 1, L), (130, 1, L), (180, 0, L)],
        "zzz.y": [(0, -138, L), (180, -178, L)],
        "shadow.sx": c((0, 1.15), (90, 1.18), (180, 1.15)),
    }),
}
ORDER = ["idle", "wave", "point", "think", "cheer", "sleep"]


def build(poses=ORDER):
    n, roots = build_art()
    tl = Timeline()
    markers, offset = [], 0
    for name in poses:
        dur, keys = POSES[name]
        for k, v in keys.items():
            obj, attr = k.split(".")
            tl.key(n[obj], attr, v, offset)
        # glow pulse on the antenna and chest, once per loop of the pose
        half = dur // 2
        tl.key(n["glow"], "op", c((0, 0.25), (half, 0.75), (dur, 0.25)), offset)
        tl.key(n["chest"], "op", c((0, 0.35), (half, 0.9), (dur, 0.35)), offset)
        markers.append((name, offset, dur))
        offset += dur + 1
    # shadow scale is a 2D property: copy x onto y
    tl.apply()
    n["shadow"].sy = n["shadow"].sx = n["shadow"].sx
    n["shadow"].sy = _const_like(n["shadow"].sx, 1.15)
    for part in ("eyes", "mouth"):
        if not hasattr(n[part].sx, "kfs") and hasattr(n[part].sy, "kfs"):
            n[part].sx = _const_like(n[part].sy, n[part].sx)
        if not hasattr(n[part].sy, "kfs") and hasattr(n[part].sx, "kfs"):
            n[part].sy = _const_like(n[part].sx, n[part].sy)
    return comp("Orbit", 512, 512, offset - 1, roots, markers), markers


def _const_like(anim, value):
    """A track with the same frames as `anim` holding `value`, so 2D merges line up."""
    from lottie_kit import Anim
    return Anim([(t, value, e) for t, _, e in anim.kfs])
