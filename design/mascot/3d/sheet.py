"""Character sheet (light + dark) and before/after board for the 3D Dhaagu.

    python3 design/mascot/3d/sheet.py <renders_dir> <out_dir> [old_png_dir]
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OLD = Path(sys.argv[3]) if len(sys.argv) > 3 else None
OUT.mkdir(parents=True, exist_ok=True)
F = "/usr/share/fonts/opentype/inter/Inter-{}.otf"
font = lambda w, s: ImageFont.truetype(F.format(w), s)
LOOKS = [("hello", "Namaste! I'm Dhaagu"), ("happy", "All filings in one thread"), ("point", "Look, it's due Friday"),
         ("think", "Hmm, DIR-3 KYC?"), ("panic", "Penalty ₹100/day?!"), ("smug", "Filed. Two weeks early."),
         ("cool", "Cap table? Sorted."), ("celebrate", "Round closed!"), ("love", "Clean registers"),
         ("sleepy", "Nothing due. Sleep."), ("facepalm", "Who issued shares on Excel?"), ("ca-mode", "CA mode: on"),
         ("done", "Done. Next?"), ("sad", "Missed the AGM date")]


def sheet(theme):
    bg, fg, mut, card = (("#ece9e2", "#1b2733", "#6b737b", "#f6f4ef") if theme == "light" else ("#10161c", "#f3efe7", "#9aa3ab", "#18212a"))
    W, cols, cell = 2400, 7, 320
    H = 420 + 2 * (cell + 90) + 120
    im = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(im)
    d.text((100, 90), "Dhaagu", font=font("Black", 110), fill=fg)
    d.text((104, 225), "Stakethread's brand ambassador · a spool of ink thread with a genda on top", font=font("Medium", 36), fill=mut)
    d.text((104, 280), "Deadline? Dhaagu ne dekh liya.  ·  stakethread.mldynamic.com", font=font("SemiBold", 34), fill="#f2a516")
    x0 = (W - cols * cell) // 2
    for i, (look, cap) in enumerate(LOOKS):
        r, c = divmod(i, cols)
        x, y = x0 + c * cell, 380 + r * (cell + 90)
        d.rounded_rectangle((x + 8, y + 8, x + cell - 8, y + cell + 70), 36, fill=card)
        p = Image.open(SRC / "stills" / f"{look}.png").convert("RGBA").resize((cell - 24, cell - 24), Image.LANCZOS)
        im.paste(p, (x + 12, y + 8), p)
        tw = d.textlength(cap, font=font("SemiBold", 22))
        d.text((x + (cell - tw) / 2, y + cell + 18), cap, font=font("SemiBold", 22), fill=fg)
    im.save(OUT / f"character-sheet-3d-{theme}.png", optimize=True)


def before_after():
    if not OLD:
        return
    pick = ["hello", "panic", "celebrate", "ca-mode"]
    cell = 420
    W, H = 100 + cell * 4 + 100, 260 + cell * 2 + 140
    im = Image.new("RGB", (W, H), "#ece9e2")
    d = ImageDraw.Draw(im)
    d.text((100, 70), "Dhaagu: before and after", font=font("Black", 64), fill="#1b2733")
    for row, (label, get) in enumerate((("Before · flat vector", lambda l: OLD / f"dhaagu-{l}.png"), ("After · 3D, film lighting", lambda l: SRC / "stills" / f"{l}.png"))):
        y = 200 + row * (cell + 70)
        d.text((100, y), label, font=font("SemiBold", 30), fill="#6b737b")
        for i, l in enumerate(pick):
            p = Image.open(get(l)).convert("RGBA").resize((cell - 20, cell - 20), Image.LANCZOS)
            im.paste(p, (100 + i * cell, y + 50), p)
    im.save(OUT / "before-after.png", optimize=True)


sheet("light")
sheet("dark")
before_after()
print("sheets written to", OUT)
