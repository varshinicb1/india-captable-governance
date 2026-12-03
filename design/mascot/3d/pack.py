"""Turn the Blender renders into web assets.

    python3 design/mascot/3d/pack.py [renders_dir]   (default design/mascot/3d/out)

stills/<look>.png (1024)   -> public/mascot/dhaagu3d/<look>.webp   (512 px, alpha, ~30-40 KB)
loops/<pose>/####.png      -> public/mascot/dhaagu3d/loop-<pose>.webp (animated, 24 fps, seamless)
"""
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "out"
PUB = HERE.parents[2] / "public" / "mascot" / "dhaagu3d"
PUB.mkdir(parents=True, exist_ok=True)

for png in sorted((SRC / "stills").glob("*.png")):
    im = Image.open(png).convert("RGBA").resize((512, 512), Image.LANCZOS)
    out = PUB / f"{png.stem}.webp"
    im.save(out, "WEBP", quality=86, method=6, alpha_quality=90)
    print(f"{out.name}: {out.stat().st_size // 1024} KB")

for d in sorted(p for p in (SRC / "loops").glob("*") if p.is_dir()):
    frames = [Image.open(f).convert("RGBA") for f in sorted(d.glob("*.png"))]
    if not frames:
        continue
    out = PUB / f"loop-{d.name}.webp"
    frames[0].save(out, "WEBP", save_all=True, append_images=frames[1:], duration=round(1000 / 24), loop=0,
                   quality=72, method=6, alpha_quality=80, minimize_size=True)
    print(f"{out.name}: {len(frames)} frames, {out.stat().st_size // 1024} KB")
