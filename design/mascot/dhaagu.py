"""Dhaagu, the Stakethread mascot: a little spool of ink thread with a marigold topknot.

Every expression and pose is generated from parameters so the character stays on-model
across the website, the app, stickers and reels.

    python3 design/mascot/dhaagu.py            # writes design/mascot/out/*.svg
    python3 design/mascot/dhaagu.py --public   # also copies the web set to public/mascot/dhaagu/

Model sheet (keep these when drawing Dhaagu anywhere else):
  * 512 x 512 artboard, feet on y = 452, centre line x = 256.
  * Spool: sandalwood flanges (top y 118-160, bottom y 398-440), ink winding between them
    with faint curved winding lines (they double as ledger rules).
  * Topknot: a marigold (genda) flower, 10 petals, sits on the top flange.
  * Face sits on the winding: two big white eyes, cream brows, cream mouth, coral blush.
  * Arms are the loose thread end, ink, each finishing in a marigold knot "hand".
  * Sticker outline: a cream rim around the whole silhouette so it reads on light and dark.
"""
from __future__ import annotations

import math
import shutil
import sys
from dataclasses import dataclass, field
from pathlib import Path

INK = "#1b2733"
INK_DEEP = "#0d151d"
INK_LIGHT = "#2d4459"
SANDAL = "#f1ddb4"
SANDAL_DEEP = "#cfa76a"
SANDAL_EDGE = "#a9824a"
MARIGOLD = "#f2a516"
MARIGOLD_DEEP = "#d9800b"
MARIGOLD_LIGHT = "#ffd36b"
CREAM = "#fff6e6"
CORAL = "#ff7a59"
TONGUE = "#ff8f73"
RED = "#e5484d"


@dataclass
class Look:
    name: str
    eyes: str = "open"  # open happy wink closed wide heart side star tear
    gaze: tuple[float, float] = (0, 0)
    brows: str = "soft"  # soft up worried angry flat raised none
    mouth: str = "smile"  # smile grin o flat smirk wobble small tongue
    arms: str = "rest"  # rest wave point cheer think hold facepalm shrug thumbs
    tilt: float = 0.0
    squash: float = 1.0
    extras: list[str] = field(default_factory=list)  # sweat zzz sparkle confetti shades specs question rupee check heart-pop tear
    blush: bool = True
    caption: str = ""


def _eye(cx: float, cy: float, kind: str, gaze, side: str) -> str:
    gx, gy = gaze
    out = []
    if kind in ("open", "wide", "side", "star", "tear"):
        rx, ry = (24, 28) if kind != "wide" else (27, 32)
        out.append(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#fff"/>')
        if kind == "star":
            out.append(_star(cx + gx, cy + gy, 15, 7, MARIGOLD))
        else:
            pr = 13 if kind != "wide" else 8
            px, py = cx + gx * 9, cy + gy * 9
            if kind == "side":
                px = cx + (11 if gx >= 0 else -11)
            out.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="{pr}" fill="{INK_DEEP}"/>')
            out.append(f'<circle cx="{px + 4:.1f}" cy="{py - 5:.1f}" r="{4.5 if kind != "wide" else 3}" fill="#fff"/>')
            if kind != "wide":
                out.append(f'<circle cx="{px - 5:.1f}" cy="{py + 5:.1f}" r="2" fill="#fff" opacity=".8"/>')
        if kind == "side":
            # heavy upper lid for the side-eye
            out.append(
                f'<path d="M{cx - 26} {cy - 30} H{cx + 26} V{cy - 2} Q{cx} {cy + 4} {cx - 26} {cy - 2} Z" fill="{INK}"/>'
                f'<path d="M{cx - 25} {cy - 2} Q{cx} {cy + 4} {cx + 25} {cy - 2}" stroke="{CREAM}" stroke-width="4" fill="none" stroke-linecap="round"/>'
            )
        if kind == "tear":
            out.append(
                f'<path d="M{cx - 18} {cy + 20} q -4 18 4 30" stroke="#8fd3ff" stroke-width="7" fill="none" stroke-linecap="round" opacity=".9"/>'
            )
    elif kind == "happy":
        out.append(
            f'<path d="M{cx - 20} {cy + 6} Q{cx} {cy - 22} {cx + 20} {cy + 6}" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round"/>'
        )
    elif kind == "closed":
        out.append(
            f'<path d="M{cx - 19} {cy} Q{cx} {cy + 14} {cx + 19} {cy}" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round"/>'
        )
    elif kind == "wink":
        if side == "R":
            out.append(
                f'<path d="M{cx - 20} {cy + 2} Q{cx} {cy - 14} {cx + 20} {cy + 2}" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round"/>'
            )
        else:
            return _eye(cx, cy, "open", gaze, side)
    elif kind == "heart":
        out.append(_heart(cx, cy + 2, 30, CORAL))
        out.append(f'<circle cx="{cx - 8}" cy="{cy - 7}" r="4" fill="#fff" opacity=".85"/>')
    return "".join(out)


def _star(cx, cy, r1, r2, fill) -> str:
    pts = []
    for i in range(10):
        r = r1 if i % 2 == 0 else r2
        a = -math.pi / 2 + i * math.pi / 5
        pts.append(f"{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="{fill}" stroke="{MARIGOLD_DEEP}" stroke-width="2" stroke-linejoin="round"/>'


def _heart(cx, cy, s, fill, stroke=None) -> str:
    k = s / 30
    d = (
        f"M{cx} {cy + 14 * k} "
        f"C{cx - 30 * k} {cy - 4 * k} {cx - 18 * k} {cy - 28 * k} {cx} {cy - 12 * k} "
        f"C{cx + 18 * k} {cy - 28 * k} {cx + 30 * k} {cy - 4 * k} {cx} {cy + 14 * k} Z"
    )
    st = f' stroke="{stroke}" stroke-width="3"' if stroke else ""
    return f'<path d="{d}" fill="{fill}"{st}/>'


def _brows(kind: str) -> str:
    L, R = (218, 206), (294, 206)
    shapes = {
        "soft": ((-14, 2, 14, -2), (-14, -2, 14, 2)),
        "up": ((-14, -2, 14, -8), (-14, -8, 14, -2)),
        "raised": ((-14, -10, 14, -14), (-14, -2, 14, 2)),
        "worried": ((-14, -8, 14, 4), (-14, 4, 14, -8)),
        "angry": ((-14, -6, 14, 6), (-14, 6, 14, -6)),
        "flat": ((-14, 0, 14, 0), (-14, 0, 14, 0)),
    }
    if kind == "none" or kind not in shapes:
        return ""
    out = []
    for (bx, by), (x1, y1, x2, y2) in zip((L, R), shapes[kind]):
        out.append(
            f'<path d="M{bx + x1} {by + y1} Q{bx} {by + min(y1, y2) - 6} {bx + x2} {by + y2}" '
            f'stroke="{CREAM}" stroke-width="8" fill="none" stroke-linecap="round"/>'
        )
    return "".join(out)


def _mouth(kind: str) -> str:
    cx, cy = 256, 300
    if kind == "smile":
        return f'<path d="M{cx - 20} {cy - 4} Q{cx} {cy + 16} {cx + 20} {cy - 4}" stroke="{CREAM}" stroke-width="8" fill="none" stroke-linecap="round"/>'
    if kind == "grin":
        return (
            f'<path d="M{cx - 26} {cy - 8} Q{cx} {cy - 4} {cx + 26} {cy - 8} Q{cx + 22} {cy + 26} {cx} {cy + 26} Q{cx - 22} {cy + 26} {cx - 26} {cy - 8} Z" fill="{INK_DEEP}" stroke="{CREAM}" stroke-width="5" stroke-linejoin="round"/>'
            f'<path d="M{cx - 12} {cy + 20} Q{cx} {cy + 8} {cx + 12} {cy + 20} Q{cx} {cy + 26} {cx - 12} {cy + 20} Z" fill="{TONGUE}"/>'
        )
    if kind == "tongue":
        return (
            f'<path d="M{cx - 20} {cy - 4} Q{cx} {cy + 14} {cx + 20} {cy - 4}" stroke="{CREAM}" stroke-width="8" fill="none" stroke-linecap="round"/>'
            f'<path d="M{cx + 2} {cy + 6} q 2 20 14 16 q 8 -4 2 -20 Z" fill="{TONGUE}" stroke="{CREAM}" stroke-width="3"/>'
        )
    if kind == "o":
        return f'<ellipse cx="{cx}" cy="{cy + 6}" rx="13" ry="17" fill="{INK_DEEP}" stroke="{CREAM}" stroke-width="5"/>'
    if kind == "small":
        return f'<ellipse cx="{cx}" cy="{cy + 4}" rx="6" ry="7" fill="{INK_DEEP}" stroke="{CREAM}" stroke-width="4"/>'
    if kind == "flat":
        return f'<path d="M{cx - 16} {cy + 2} H{cx + 16}" stroke="{CREAM}" stroke-width="7" stroke-linecap="round"/>'
    if kind == "smirk":
        return f'<path d="M{cx - 14} {cy + 4} Q{cx + 6} {cy + 8} {cx + 22} {cy - 8}" stroke="{CREAM}" stroke-width="8" fill="none" stroke-linecap="round"/>'
    if kind == "wobble":
        return f'<path d="M{cx - 24} {cy + 6} l8 -8 l8 8 l8 -8 l8 8 l8 -8" stroke="{CREAM}" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    return ""


# Arms: (shoulder, control, hand) per side. Shoulders sit on the winding edges.
ARMS = {
    "rest": (((160, 318), (122, 346), (132, 386)), ((352, 318), (390, 346), (380, 386))),
    "wave": (((160, 318), (122, 346), (132, 386)), ((352, 300), (420, 290), (418, 196))),
    "point": (((160, 318), (122, 346), (132, 386)), ((352, 300), (410, 300), (446, 262))),
    "cheer": (((160, 300), (100, 270), (106, 184)), ((352, 300), (412, 270), (406, 184))),
    "think": (((160, 318), (122, 346), (132, 386)), ((352, 318), (340, 380), (290, 334))),
    "hold": (((160, 318), (176, 380), (214, 368)), ((352, 318), (336, 380), (298, 368))),
    "facepalm": (((160, 318), (122, 346), (132, 386)), ((352, 300), (330, 330), (300, 250))),
    "shrug": (((160, 310), (110, 330), (96, 278)), ((352, 310), (402, 330), (416, 278))),
    "thumbs": (((160, 318), (122, 346), (132, 386)), ((352, 312), (420, 330), (412, 262))),
}


# When set (by the Rive build), movable parts are wrapped in pivot groups with ids instead of CSS classes.
PIVOT_PREFIX = ""


def _pivot(name: str, x: float, y: float, inner: str) -> str:
    if not PIVOT_PREFIX:
        return inner
    return f'<g id="{PIVOT_PREFIX}{name}" transform="translate({x} {y})"><g transform="translate({-x} {-y})">{inner}</g></g>'


def _arms(kind: str) -> tuple[str, list[tuple[float, float]]]:
    out, hands = [], []
    front = kind in ("think", "hold", "facepalm")
    for side, ((sx, sy), (cx, cy), (hx, hy)) in zip("LR", ARMS.get(kind, ARMS["rest"])):
        g = []
        if front:
            g.append(f'<path d="M{sx} {sy} Q{cx} {cy} {hx} {hy}" stroke="{CREAM}" stroke-width="21" fill="none" stroke-linecap="round"/>')
        g.append(
            f'<path d="M{sx} {sy} Q{cx} {cy} {hx} {hy}" stroke="{INK}" stroke-width="13" fill="none" stroke-linecap="round"/>'
            f'<path d="M{sx} {sy} Q{cx} {cy} {hx} {hy}" stroke="{INK_LIGHT}" stroke-width="3" fill="none" stroke-linecap="round" stroke-dasharray="2 9" opacity=".8"/>'
        )
        g.append(_knot(hx, hy, 13))
        if kind == "thumbs" and side == "R":
            g.append(f'<rect x="{hx - 5}" y="{hy - 30}" width="10" height="22" rx="5" fill="{MARIGOLD}" stroke="{MARIGOLD_DEEP}" stroke-width="2"/>')
        if PIVOT_PREFIX:
            out.append(
                f'<g id="{PIVOT_PREFIX}arm{side}" transform="translate({sx} {sy})"><g transform="translate({-sx} {-sy})">{"".join(g)}</g></g>'
            )
        else:
            out.append(f'<g class="arm arm-{side}" style="transform-origin:{sx}px {sy}px">{"".join(g)}</g>')
        hands.append((hx, hy))
    return "".join(out), hands


def _knot(x, y, r) -> str:
    return (
        f'<circle cx="{x}" cy="{y}" r="{r}" fill="{MARIGOLD}" stroke="{MARIGOLD_DEEP}" stroke-width="2.5"/>'
        f'<path d="M{x - r * .55} {y - r * .1} q {r * .55} {-r * .6} {r * 1.1} 0" stroke="{MARIGOLD_LIGHT}" stroke-width="2.5" fill="none" stroke-linecap="round"/>'
    )


def _marigold(cx, cy, r=40) -> str:
    """Genda phool topknot: three rings of rounded petals and two leaves."""
    out = [
        f'<path d="M{cx - 6} {cy + 20} q -34 -2 -46 -26 q 30 -6 46 26 Z" fill="#4f8a3c" stroke="#2f5d24" stroke-width="2.5"/>',
        f'<path d="M{cx + 6} {cy + 20} q 34 -2 46 -26 q -30 -6 -46 26 Z" fill="#5c9a46" stroke="#2f5d24" stroke-width="2.5"/>',
    ]
    for rr, pw, ph, col, n, off in (
        (r * 0.66, r * 0.34, r * 0.24, MARIGOLD_DEEP, 14, 0.0),
        (r * 0.42, r * 0.3, r * 0.22, MARIGOLD, 11, 0.25),
        (r * 0.18, r * 0.26, r * 0.2, MARIGOLD_LIGHT, 7, 0.1),
    ):
        for i in range(n):
            a = off + i * 2 * math.pi / n
            x, y = cx + rr * math.cos(a), cy + rr * math.sin(a) * 0.8
            out.append(
                f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="{pw:.1f}" ry="{ph:.1f}" fill="{col}" '
                f'stroke="{MARIGOLD_DEEP}" stroke-width="1.2" transform="rotate({math.degrees(a):.0f} {x:.1f} {y:.1f})"/>'
            )
    out.append(f'<circle cx="{cx}" cy="{cy}" r="{r * 0.16:.1f}" fill="{MARIGOLD_DEEP}"/>')
    return f'<g>{"".join(out)}</g>'


def _extras(extras: list[str], hands) -> str:
    out = []
    for e in extras:
        if e == "sweat":
            out.append(
                f'<path d="M352 176 q 14 22 0 30 q -14 -8 0 -30 Z" fill="#8fd3ff" stroke="#3a9bd9" stroke-width="2.5"/>'
            )
        elif e == "zzz":
            for i, (x, y, s) in enumerate(((356, 150, 26), (390, 112, 34), (432, 66, 44))):
                out.append(
                    f'<text x="{x}" y="{y}" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="{s}" fill="{INK}" opacity="{0.55 + i * 0.2:.2f}">z</text>'
                )
        elif e == "sparkle":
            for x, y, s in ((96, 150, 16), (420, 130, 20), (440, 330, 12), (78, 300, 10)):
                out.append(_sparkle(x, y, s, MARIGOLD))
        elif e == "confetti":
            cols = [MARIGOLD, CORAL, "#4fbf8f", "#6aa8ff", MARIGOLD_DEEP]
            pts = [(70, 90), (120, 50), (180, 70), (330, 56), (390, 84), (450, 120), (60, 210), (456, 230), (96, 380), (430, 400)]
            for i, (x, y) in enumerate(pts):
                c = cols[i % len(cols)]
                if i % 2:
                    out.append(f'<rect x="{x}" y="{y}" width="14" height="7" rx="2" fill="{c}" transform="rotate({i * 37} {x} {y})"/>')
                else:
                    out.append(f'<circle cx="{x}" cy="{y}" r="6" fill="{c}"/>')
        elif e == "shades":
            out.append(
                f'<g><path d="M182 236 H330" stroke="{INK_DEEP}" stroke-width="7"/>'
                f'<path d="M186 232 h62 v18 q0 22 -31 22 q-31 0 -31 -22 Z" fill="{INK_DEEP}" stroke="{CREAM}" stroke-width="3"/>'
                f'<path d="M264 232 h62 v18 q0 22 -31 22 q-31 0 -31 -22 Z" fill="{INK_DEEP}" stroke="{CREAM}" stroke-width="3"/>'
                f'<path d="M196 240 l14 0" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>'
                f'<path d="M274 240 l14 0" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/></g>'
            )
        elif e == "specs":
            out.append(
                f'<g fill="none" stroke="{MARIGOLD}" stroke-width="5"><circle cx="218" cy="250" r="31"/><circle cx="294" cy="250" r="31"/>'
                f'<path d="M249 246 q7 -6 14 0"/><path d="M187 246 l-24 -6"/><path d="M325 246 l24 -6"/></g>'
            )
        elif e == "question":
            out.append(
                f'<text x="372" y="150" font-family="Inter, Arial, sans-serif" font-weight="900" font-size="72" fill="{MARIGOLD}" stroke="{INK}" stroke-width="3">?</text>'
            )
        elif e == "rupee":
            for x, y, s, o in ((396, 130, 46, 1), (440, 80, 34, 0.75), (360, 74, 28, 0.55)):
                out.append(
                    f'<text x="{x}" y="{y}" font-family="Inter, Arial, sans-serif" font-weight="900" font-size="{s}" fill="{RED}" opacity="{o}">₹</text>'
                )
        elif e == "check":
            out.append(
                f'<circle cx="420" cy="140" r="40" fill="#4fbf8f" stroke="{CREAM}" stroke-width="5"/>'
                f'<path d="M400 140 l14 14 l26 -28" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
            )
        elif e == "heart-pop":
            for x, y, s in ((400, 150, 28), (440, 96, 20), (110, 140, 18)):
                out.append(_heart(x, y, s, CORAL))
        elif e == "file":
            # a little filing folder held between the hands
            out.append(
                f'<g transform="rotate(-6 256 372)"><rect x="200" y="330" width="112" height="78" rx="10" fill="{CREAM}" stroke="{SANDAL_EDGE}" stroke-width="3"/>'
                f'<path d="M216 352 h70 M216 368 h54 M216 384 h62" stroke="{INK}" stroke-width="5" stroke-linecap="round" opacity=".6"/>'
                f'<circle cx="294" cy="388" r="10" fill="{RED}" opacity=".85"/></g>'
            )
        elif e == "phone":
            hx, hy = hands[1]
            out.append(
                f'<g transform="rotate(14 {hx} {hy})"><rect x="{hx - 22}" y="{hy - 70}" width="44" height="76" rx="9" fill="{INK_DEEP}" stroke="{CREAM}" stroke-width="3"/>'
                f'<rect x="{hx - 16}" y="{hy - 62}" width="32" height="56" rx="4" fill="#6aa8ff"/></g>'
            )
    return "".join(out)


def _sparkle(x, y, s, fill) -> str:
    return (
        f'<path d="M{x} {y - s} Q{x + s * .18} {y - s * .18} {x + s} {y} Q{x + s * .18} {y + s * .18} {x} {y + s} '
        f'Q{x - s * .18} {y + s * .18} {x - s} {y} Q{x - s * .18} {y - s * .18} {x} {y - s} Z" fill="{fill}"/>'
    )


FACE_EXTRAS = ("shades", "specs")
BARREL = "M170 160 C134 220 134 340 170 400 H342 C378 340 378 220 342 160 Z"


def _barrel_half(y: float) -> float:
    """Half-width of the thread winding at height y (it bulges like a full bobbin)."""
    t = (y - 160) / 240
    return 86 + 22 * math.sin(math.pi * max(0.0, min(1.0, t)))


def body(look: Look) -> str:
    """The character without background, extras drawn behind/in front as appropriate."""
    arms_svg, hands = _arms(look.arms)
    winding = []
    for i, y in enumerate(range(176, 396, 15)):
        half = _barrel_half(y) - 4
        winding.append(
            f'<path d="M{256 - half:.1f} {y} Q256 {y + 8} {256 + half:.1f} {y}" stroke="{INK_LIGHT}" stroke-width="2.4" fill="none" opacity="{0.5 if i % 3 else 0.9}"/>'
        )
    blush = (
        f'<ellipse cx="190" cy="292" rx="17" ry="10" fill="{CORAL}" opacity=".55"/>'
        f'<ellipse cx="322" cy="292" rx="17" ry="10" fill="{CORAL}" opacity=".55"/>'
        if look.blush
        else ""
    )
    figure = f"""
  <g class="feet"><ellipse cx="216" cy="448" rx="26" ry="13" fill="{INK_DEEP}"/><ellipse cx="296" cy="448" rx="26" ry="13" fill="{INK_DEEP}"/></g>
  <g class="arms-back">{arms_svg if look.arms in ("rest", "wave", "point", "cheer", "shrug", "thumbs") else ""}</g>
  <g class="spool">
    <path d="{BARREL}" fill="url(#dg-ink)"/>
    {"".join(winding)}
    <path d="M160 190 C148 250 148 330 160 384" stroke="#fff" stroke-width="12" opacity=".08" fill="none" stroke-linecap="round"/>
    <rect x="124" y="392" width="264" height="46" rx="23" fill="url(#dg-wood)" stroke="{SANDAL_EDGE}" stroke-width="3"/>
    <path d="M144 402 H368" stroke="#fff" stroke-width="5" opacity=".55" stroke-linecap="round"/>
    <rect x="124" y="122" width="264" height="46" rx="23" fill="url(#dg-wood)" stroke="{SANDAL_EDGE}" stroke-width="3"/>
    <path d="M144 132 H368" stroke="#fff" stroke-width="5" opacity=".6" stroke-linecap="round"/>
  </g>
  <g class="topknot" style="transform-origin:256px 140px">{_pivot("knot", 256, 140, _marigold(256, 104, 46))}</g>
  <g class="face" transform="translate(256 270) scale(1.15) translate(-256 -256)">
    {blush}
    <g class="eyes" style="transform-origin:256px 250px"><g class="eye">{_pivot("eyeL", 218, 250, _eye(218, 250, look.eyes, look.gaze, "L"))}</g><g class="eye">{_pivot("eyeR", 294, 250, _eye(294, 250, look.eyes, look.gaze, "R"))}</g></g>
    {_brows(look.brows)}
    {_mouth(look.mouth)}
    {_extras([e for e in look.extras if e in FACE_EXTRAS], [])}
  </g>
  <g class="arms-front">{arms_svg if look.arms in ("think", "hold", "facepalm") else ""}</g>
  <g class="extras">{_extras([e for e in look.extras if e not in FACE_EXTRAS], hands)}</g>"""
    sy = look.squash
    tf = f"rotate({look.tilt} 256 448) translate(256 448) scale({1 / sy ** 0.5:.3f} {sy:.3f}) translate(-256 -448)"
    return f'<g class="dhaagu" transform="{tf}">{figure}</g>'


DEFS = f"""<defs>
  <linearGradient id="dg-ink" x1="0" x2="1"><stop offset="0" stop-color="{INK_LIGHT}"/><stop offset=".45" stop-color="{INK}"/><stop offset="1" stop-color="{INK_DEEP}"/></linearGradient>
  <linearGradient id="dg-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{SANDAL}"/><stop offset="1" stop-color="{SANDAL_DEEP}"/></linearGradient>
  <filter id="dg-sticker" x="-10%" y="-10%" width="120%" height="120%">
    <feMorphology in="SourceAlpha" operator="dilate" radius="7" result="d"/>
    <feFlood flood-color="{CREAM}"/><feComposite in2="d" operator="in" result="rim"/>
    <feMorphology in="SourceAlpha" operator="dilate" radius="8" result="d2"/>
    <feGaussianBlur in="d2" stdDeviation="6" result="b"/><feOffset dy="6" in="b" result="o"/>
    <feFlood flood-color="{INK_DEEP}" flood-opacity=".22"/><feComposite in2="o" operator="in" result="sh"/>
    <feMerge><feMergeNode in="sh"/><feMergeNode in="rim"/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
</defs>"""


def svg(look: Look, sticker: bool = True, bg: str | None = None) -> str:
    background = f'<rect width="512" height="512" fill="{bg}"/>' if bg else ""
    shadow = '<ellipse cx="256" cy="462" rx="120" ry="14" fill="#0d151d" opacity=".12"/>' if not sticker else ""
    filt = ' filter="url(#dg-sticker)"' if sticker else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
        f'<title>Dhaagu, the Stakethread thread spool, {look.name}</title>{DEFS}{background}{shadow}'
        f"<g{filt}>{body(look)}</g></svg>"
    )


ANIM_CSS = {
    "base": """
.bob{animation:dg-bob 2.4s ease-in-out infinite;transform-origin:256px 448px}
.eye{animation:dg-blink 4.2s infinite;transform-box:fill-box;transform-origin:center}
.topknot{animation:dg-sway 3.2s ease-in-out infinite}
@keyframes dg-bob{0%,100%{transform:translateY(0) scale(1,1)}45%{transform:translateY(-12px) scale(.985,1.02)}90%{transform:translateY(0) scale(1.03,.97)}}
@keyframes dg-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.08)}}
@keyframes dg-sway{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}
""",
    "wave": """
.arm-R{animation:dg-wave 2.4s ease-in-out infinite}
@keyframes dg-wave{0%,55%,100%{transform:rotate(0)}10%,30%{transform:rotate(-16deg)}20%,40%{transform:rotate(12deg)}}
""",
    "cheer": """
.bob{animation:dg-jump 1.6s cubic-bezier(.3,0,.3,1) infinite}
.arm-L{animation:dg-cheerL .8s ease-in-out infinite alternate}.arm-R{animation:dg-cheerR .8s ease-in-out infinite alternate}
@keyframes dg-jump{0%,100%{transform:translateY(0) scale(1.04,.96)}35%{transform:translateY(-46px) scale(.97,1.04)}70%{transform:translateY(0) scale(1.06,.94)}}
@keyframes dg-cheerL{to{transform:rotate(-12deg)}}@keyframes dg-cheerR{to{transform:rotate(12deg)}}
""",
    "think": """
.eyes{animation:dg-look 5s ease-in-out infinite}
@keyframes dg-look{0%,40%,100%{transform:translateX(0)}50%,80%{transform:translateX(10px)}}
""",
    "point": """
.arm-R{animation:dg-poke 1.4s ease-in-out infinite}
@keyframes dg-poke{0%,100%{transform:rotate(0)}50%{transform:rotate(-8deg) translateX(4px)}}
""",
}


def animated(look: "Look", moves: tuple[str, ...] = ("base",)) -> str:
    """A self-playing SVG (CSS keyframes, no runtime) for the website. Motion stops for reduced-motion users."""
    css = "".join(ANIM_CSS[m] for m in moves)
    css += "@media (prefers-reduced-motion:reduce){*{animation:none!important}}"
    inner = body(look).replace('<g class="dhaagu"', '<g class="dhaagu"', 1)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="Dhaagu, the Stakethread mascot">'
        f"{DEFS}<style>{css}</style>"
        '<ellipse cx="256" cy="458" rx="118" ry="13" fill="#0d151d" opacity=".13"/>'
        f'<g class="bob">{inner}</g></svg>'
    )


WEB_ANIMS = {
    "hello": ("base", "wave"),
    "happy": ("base",),
    "think": ("base", "think"),
    "celebrate": ("base", "cheer"),
    "point": ("base", "point"),
    "cool": ("base",),
    "sleepy": ("base",),
    "ca-mode": ("base",),
}


LOOKS = [
    Look("hello", eyes="open", brows="up", mouth="grin", arms="wave", extras=["sparkle"], caption="Namaste! I'm Dhaagu"),
    Look("happy", eyes="happy", brows="up", mouth="grin", arms="rest", caption="All filings in one thread"),
    Look("point", eyes="open", gaze=(0.8, -0.2), brows="raised", mouth="smile", arms="point", caption="Look, it's due Friday"),
    Look("think", eyes="open", gaze=(-0.6, -0.8), brows="raised", mouth="flat", arms="think", extras=["question"], caption="Hmm, DIR-3 KYC?"),
    Look("panic", eyes="wide", brows="worried", mouth="wobble", arms="shrug", extras=["sweat", "rupee"], caption="Penalty ₹100/day?!"),
    Look("smug", eyes="side", gaze=(1, 0), brows="flat", mouth="smirk", arms="rest", caption="Filed. Two weeks early."),
    Look("cool", eyes="open", brows="none", mouth="smirk", arms="thumbs", extras=["shades", "sparkle"], caption="Cap table? Sorted."),
    Look("celebrate", eyes="happy", brows="up", mouth="grin", arms="cheer", extras=["confetti"], caption="Round closed!"),
    Look("love", eyes="heart", brows="up", mouth="grin", arms="hold", extras=["heart-pop"], caption="Clean registers"),
    Look("sleepy", eyes="closed", brows="soft", mouth="small", arms="rest", tilt=-6, extras=["zzz"], caption="Nothing due. Sleep."),
    Look("facepalm", eyes="closed", brows="worried", mouth="flat", arms="facepalm", caption="Who issued shares on Excel?"),
    Look("ca-mode", eyes="open", gaze=(0, 0.4), brows="flat", mouth="smile", arms="hold", extras=["specs", "file"], caption="CA mode: on"),
    Look("done", eyes="wink", brows="up", mouth="tongue", arms="thumbs", extras=["check"], caption="Done. Next?"),
    Look("sad", eyes="tear", gaze=(0, 0.6), brows="worried", mouth="flat", arms="rest", caption="Missed the AGM date"),
]


def _minify(svg_text: str) -> str:
    import re

    svg_text = re.sub(r"(\d+\.\d)\d+", r"\1", svg_text)
    svg_text = re.sub(r">\s+<", "><", svg_text)
    return re.sub(r"\s{2,}", " ", svg_text).strip()


def main() -> None:
    root = Path(__file__).resolve().parent
    out = root / "out"
    out.mkdir(exist_ok=True)
    for look in LOOKS:
        (out / f"dhaagu-{look.name}.svg").write_text(svg(look))
        (out / f"dhaagu-{look.name}-flat.svg").write_text(svg(look, sticker=False))
    print(f"wrote {len(LOOKS) * 2} SVGs to {out}")
    if "--public" in sys.argv:
        pub = root.parents[1] / "public" / "mascot" / "dhaagu"
        pub.mkdir(parents=True, exist_ok=True)
        for look in LOOKS:
            shutil.copy(out / f"dhaagu-{look.name}.svg", pub / f"{look.name}.svg")
        for name, moves in WEB_ANIMS.items():
            look = next(l for l in LOOKS if l.name == name)
            (pub / f"{name}-animated.svg").write_text(_minify(animated(look, moves)))
        for f in pub.glob("*.svg"):
            f.write_text(_minify(f.read_text()))
        print(f"copied web set to {pub}")


if __name__ == "__main__":
    main()
