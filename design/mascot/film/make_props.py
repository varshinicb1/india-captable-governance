"""Textures for the Dhaagu film props (run with normal python3 + Pillow): excel sheets, phone screen."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent / "props"
OUT.mkdir(exist_ok=True)
F = "/usr/share/fonts/opentype/inter/Inter-{}.otf"
f = lambda w, s: ImageFont.truetype(F.format(w), s)

NAMES = ["captable_final.xlsx", "captable_final_v2.xlsx", "captable_FINAL_final.xlsx", "captable_final_v7 (CA edit).xlsx",
         "DIR-3 KYC dates.xlsx", "ESOP_pool_new.xlsx", "board_mins_draft3.docx", "MGT-7 checklist.xlsx",
         "WhatsApp: 'kal last date hai'", "Fwd: Fwd: AOC-4 reminder"]

for i, name in enumerate(NAMES):
    W, H = 850, 1100
    im = Image.new("RGB", (W, H), "#fdfcf8")
    d = ImageDraw.Draw(im)
    is_x = name.endswith("xlsx")
    head = "#1d6f42" if is_x else ("#25d366" if name.startswith("WhatsApp") else "#2b579a" if name.endswith("docx") else "#c5221f")
    d.rectangle((0, 0, W, 110), fill=head)
    d.rounded_rectangle((28, 22, 94, 88), 12, fill="white")
    d.text((44, 26), "X" if is_x else ("W" if name.endswith("docx") else "@"), font=f("Black", 50), fill=head)
    d.text((112, 34), name[:30], font=f("Bold", 34), fill="white")
    if is_x:
        for r in range(22):
            y = 140 + r * 42
            d.line((0, y, W, y), fill="#d9dde1", width=2)
            for c in range(6):
                x = 60 + c * 130
                d.line((x, 120, x, H), fill="#e3e6e9", width=2)
                if r and c and (r * 7 + c * 3 + i) % 4:
                    d.text((x + 12, y + 8), f"{(r * 913 + c * 77 + i * 31) % 9000 + 100:,}", font=f("Medium", 22), fill="#333")
            d.text((14, y + 8), str(r + 1), font=f("Medium", 20), fill="#8a9096")
        d.rectangle((60 + 130 * 2, 140 + 42 * 6, 60 + 130 * 3, 140 + 42 * 7), outline="#e5484d", width=5)
        d.text((60 + 130 * 2 + 10, 140 + 42 * 6 + 6), "#REF!", font=f("Bold", 24), fill="#e5484d")
    else:
        for r in range(14):
            y = 170 + r * 62
            d.rounded_rectangle((50, y, 50 + 300 + (r * 97 + i * 53) % 420, y + 34), 10, fill="#e9ecef")
        d.text((50, H - 160), "Last date: KAL", font=f("Black", 54), fill="#e5484d")
    im.save(OUT / f"sheet{i}.png")

# phone screen: Stakethread Today, everything on one thread
W, H = 750, 1500
im = Image.new("RGB", (W, H), "#ece9e2")
d = ImageDraw.Draw(im)
d.rounded_rectangle((40, 80, 120, 160), 22, fill="#1b2733")
d.text((63, 86), "S", font=f("Black", 58), fill="#f2a516")
d.text((140, 96), "Stakethread", font=f("Bold", 44), fill="#1b2733")
d.rounded_rectangle((40, 210, W - 40, 470), 40, fill="#fbfaf7")
d.text((80, 250), "Today", font=f("Medium", 32), fill="#6b737b")
d.text((80, 300), "3 things due.", font=f("Black", 58), fill="#1b2733")
d.text((80, 380), "Fine so far: ₹0", font=f("SemiBold", 36), fill="#2f9e6b")
rows = [("DIR-3 KYC · 2 directors", "Tomorrow", "#e5484d"), ("MGT-7 · annual return", "Fri", "#f2a516"),
        ("Board meeting · Q3", "12 Dec", "#f2a516"), ("PAS-3 · allotment", "Filed", "#2f9e6b"), ("ESOP vesting", "Done", "#2f9e6b")]
for k, (t, when, c) in enumerate(rows):
    y = 520 + k * 150
    d.rounded_rectangle((40, y, W - 40, y + 124), 34, fill="#fbfaf7")
    d.ellipse((76, y + 46, 108, y + 78), fill=c)
    d.text((130, y + 22), t, font=f("SemiBold", 34), fill="#1b2733")
    d.text((130, y + 68), when, font=f("Medium", 28), fill="#6b737b")
d.line((92, 600, 92, 520 + 4 * 150 + 60), fill="#1b2733", width=4)
d.text((40, H - 110), "stakethread.mldynamic.com", font=f("SemiBold", 32), fill="#6b737b")
im.save(OUT / "phone.png")
print("props written to", OUT)
