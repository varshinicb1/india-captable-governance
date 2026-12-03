"""Edit the rendered Dhaagu film shots into ads with HyperFrames.

    python3 design/mascot/film/cut.py <shots_dir> <out_dir>

<shots_dir>/<shot>/####.png come from film.py (square). This writes and renders:
  dhaagu-film-9x16.mp4      full film, 1080x1920 (Instagram / Facebook Reels, YouTube Shorts)
  dhaagu-film-16x9.mp4      full film, 1920x1080 (YouTube, Facebook feed)
  dhaagu-film-15s-9x16.mp4  15 second cutdown for paid ads
  dhaagu-film-1x1.mp4       square feed version (Instagram / Facebook feed)
Each with voiceover, word-timed captions, music bed, sfx and the Stakethread end card.
"""
from __future__ import annotations

import html
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "reels"))
sys.path.insert(0, str(HERE))
import build_reel as R  # noqa: E402  (Sarvam STT word timings, caption chunking, highlight markup)
from shots import FPS, SHOTS  # noqa: E402

SITE = "stakethread.mldynamic.com"
LOGO = (HERE.parents[2] / "public" / "brand" / "logo.svg").read_text()
TEXT = {
    "s1": dict(hook="Raat ke *11 baje...*", say=None),
    "s2": dict(hook="Kal *deadline* hai?!", say="Kal *deadline* hai?!"),
    "s3": dict(hook="Sab *bikhra* hua", say="*Excel* mein. *WhatsApp* pe. *Email* mein. Sab bikhra hua."),
    "s4": dict(hook="Ruko...", say="Ruko. Main *hoon na.*"),
    "s5": dict(hook="*Ek thread.* Sab kuch.", say="Har *share,* har *filing,* har *deadline.* Ek thread mein."),
    "s6": dict(hook="Deadline? *Dekh liya.*", say="Deadline? *Dhaagu* ne dekh liya."),
    "s7": dict(hook=None, say="*Stakethread.* Teen din free."),
}
SFX = {"s1": "pop", "s2": "whoosh", "s3": "pop", "s4": "pop", "s5": "whoosh", "s6": "ding", "s7": "ding"}
LAYOUTS = {
    "9x16": dict(W=1080, H=1920, vx=0, vy=380, vs=1080),
    "16x9": dict(W=1920, H=1080, vx=840, vy=0, vs=1080),
    "1x1": dict(W=1080, H=1080, vx=0, vy=0, vs=1080),
}


def encode_shots(shots_dir: Path, order, work: Path) -> list[tuple[str, float]]:
    out = []
    for s in order:
        mp4 = work / f"{s}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", str(shots_dir / s / "%04d.png"),
                        "-c:v", "libx264", "-preset", "slow", "-crf", "10", "-pix_fmt", "yuv420p", str(mp4)], check=True)
        out.append((s, SHOTS[s]["frames"] / FPS))
    return out


def css(L):
    W, H, vx, vy, vs = L["W"], L["H"], L["vx"], L["vy"], L["vs"]
    wide, sq = W > H, W == H
    hook_box = (f"left:60px;width:{vx - 120}px;top:180px;text-align:left;font-size:78px" if wide
                else "left:60px;right:60px;top:80px;text-align:center;font-size:74px" if sq
                else "left:60px;right:60px;top:120px;text-align:center;font-size:92px")
    cap_box = (f"left:60px;width:{vx - 120}px;top:560px;text-align:left;font-size:58px" if wide
               else "left:50px;right:50px;bottom:90px;text-align:center;font-size:62px" if sq
               else "left:50px;right:50px;top:1530px;text-align:center;font-size:72px")
    return f"""
*{{box-sizing:border-box}} html,body{{margin:0;width:{W}px;height:{H}px;overflow:hidden;background:#0f1418}}
#stage{{position:relative;width:{W}px;height:{H}px;overflow:hidden;font-family:'Inter Display','Inter',sans-serif;color:#fff;
  background:radial-gradient({W}px {H * 0.7:.0f}px at 50% 35%,#2a2116 0%,#121820 55%,#0b0f13 100%)}}
.shot{{position:absolute;left:{vx}px;top:{vy}px;width:{vs}px;height:{vs}px;object-fit:cover;visibility:hidden}}
#frame{{position:absolute;left:{vx}px;top:{vy}px;width:{vs}px;height:{vs}px;pointer-events:none;
  box-shadow:inset 0 0 120px rgba(0,0,0,.35){';border-radius:0' if sq else ''}}}
.hook{{position:absolute;{hook_box};font-weight:900;line-height:1.02;letter-spacing:-2px;visibility:hidden;
  text-shadow:0 6px 24px rgba(0,0,0,.45)}}
.hl{{background:#f2a516;color:#10161c;padding:0 14px;border-radius:16px;box-decoration-break:clone;-webkit-box-decoration-break:clone;text-shadow:none}}
.cap{{position:absolute;{cap_box};font-weight:900;line-height:1.08;letter-spacing:-1px;visibility:hidden;
  -webkit-text-stroke:12px #0b0f13;paint-order:stroke fill;text-shadow:0 6px 0 #0b0f13}}
.cap .on{{color:#f2a516}} .cap .w{{display:inline-block;margin:0 8px}}
#brand{{position:absolute;{'left:60px;bottom:60px' if wide else 'left:50%;transform:translateX(-50%);top:40px' if not sq else 'left:40px;top:30px'};
  display:flex;align-items:center;gap:14px;font-weight:800;font-size:{30 if sq else 34}px;letter-spacing:-.5px;color:rgba(255,255,255,.8)}}
#brand svg{{width:{44 if sq else 52}px;height:{44 if sq else 52}px}}
#end{{position:absolute;visibility:hidden;{'left:60px;width:' + str(vx - 120) + 'px;top:200px;text-align:left' if wide else 'left:0;right:0;bottom:' + ('120' if sq else '150') + 'px;text-align:center'}}}
#end .word{{font-size:{86 if sq else 110}px;font-weight:900;letter-spacing:-4px;line-height:1}}
#end .logo svg{{width:{110 if sq else 150}px;height:{110 if sq else 150}px}}
#end .tag{{font-size:{34 if sq else 44}px;font-weight:600;color:rgba(255,255,255,.82);margin-top:14px}}
#end .cta{{display:inline-block;margin-top:28px;padding:22px 46px;border-radius:999px;background:#f2a516;color:#10161c;font-size:{34 if sq else 42}px;font-weight:800}}
#end .url{{margin-top:22px;font-size:{30 if sq else 38}px;font-weight:700;color:rgba(255,255,255,.75)}}
"""


def build(name: str, layout: str, order: list[str], clips: dict, work: Path) -> Path:
    L = LAYOUTS[layout]
    proj = work / name
    if proj.exists():
        shutil.rmtree(proj)
    (proj / "a").mkdir(parents=True)
    for f in ("bed.wav", "pop.wav", "whoosh.wav", "ding.wav"):
        shutil.copy(HERE.parent / "reels" / "audio" / f, proj / "a" / f)
    els, js, audio = [], [], []
    t = 0.0
    for i, s in enumerate(order):
        dur = SHOTS[s]["frames"] / FPS
        shutil.copy(work / f"{s}.mp4", proj / "a" / f"{s}.mp4")
        els.append(f'<video class="shot" id="v{s}" src="a/{s}.mp4" data-start="{t:.3f}" data-duration="{dur:.3f}" data-track-index="{2 + i}" muted playsinline></video>')
        js.append(f'tl.set("#v{s}", {{visibility:"visible"}}, {t:.3f}); tl.set("#v{s}", {{visibility:"hidden"}}, {t + dur:.3f});')
        if i:
            js.append(f'tl.fromTo("#v{s}", {{scale:1.04}}, {{scale:1, duration:.4, ease:"power2.out"}}, {t:.3f});')
        audio.append(f'<audio data-start="{t + 0.01:.3f}" data-duration="1" data-track-index="{40 + i}" data-volume=".4" src="a/{SFX[s]}.wav"></audio>')
        txt = TEXT[s]
        if txt["hook"] and s != "s7":
            hid = f"h{s}"
            els.append(f'<div class="hook" id="{hid}">{R.hl(txt["hook"])}</div>')
            js.append(f'tl.fromTo("#{hid}", {{autoAlpha:0, y:-40, scale:.92}}, {{autoAlpha:1, y:0, scale:1, duration:.4, ease:"back.out(2)"}}, {t + 0.05:.3f});')
            js.append(f'tl.to("#{hid}", {{autoAlpha:0, duration:.2}}, {t + dur - 0.2:.3f});')
        vo = SHOTS[s]["vo"]
        if vo:
            wav, off = vo
            shutil.copy(HERE / "vo" / wav, proj / "a" / wav)
            d, _ = R.wav_info(HERE / "vo" / wav)
            audio.append(f'<audio data-start="{t + off:.3f}" data-duration="{d:.3f}" data-track-index="{10 + i}" data-volume="1" src="a/{wav}"></audio>')
            words = R.stt_words(HERE / "vo" / wav, "hi-IN")
            chunks = R.chunk_words(txt["say"], max_chars=18 if layout != "16x9" else 22)
            s0, s1 = (words[0]["start"], words[-1]["end"]) if words else (0, d)
            total = sum(len(" ".join(x for x, _ in c)) for c in chunks) or 1
            acc = 0
            if s == "s7" and layout != "16x9":
                chunks = []  # the end card already says it; captions would sit on top of it
            for ci, ch in enumerate(chunks):
                cs = t + off + s0 + (s1 - s0) * acc / total
                n = len(" ".join(x for x, _ in ch))
                ce = t + off + s0 + (s1 - s0) * (acc + n) / total
                acc += n
                cid = f"c{s}_{ci}"
                spans = "".join(f'<span class="w{" on" if h else ""}">{html.escape(w)}</span> ' for w, h in ch)
                els.append(f'<div class="cap" id="{cid}">{spans}</div>')
                js.append(f'tl.fromTo("#{cid}", {{autoAlpha:0, scale:.7}}, {{autoAlpha:1, scale:1, duration:.14, ease:"back.out(3)"}}, {cs:.3f});')
                js.append(f'tl.set("#{cid}", {{autoAlpha:0}}, {max(ce, cs + 0.3):.3f});')
        if s == "s7":
            els.append(
                f'<div id="end"><div class="logo">{LOGO}</div><div class="word">Stakethread</div>'
                f'<div class="tag">Cap table, filings, registers. Ek thread mein.</div>'
                f'<div class="cta">3 din free · link in bio</div><div class="url">{SITE}</div></div>'
            )
            js.append(f'tl.fromTo("#end", {{autoAlpha:0, y:60}}, {{autoAlpha:1, y:0, duration:.5, ease:"back.out(1.8)"}}, {t + 0.3:.3f});')
            js.append(f'tl.from("#end .cta", {{scale:.6, autoAlpha:0, duration:.4, ease:"back.out(3)"}}, {t + 0.8:.3f});')
        t += dur
    tail = 0.6
    total = round(t + tail, 3)
    audio.append(f'<audio data-start="0" data-duration="{total}" data-track-index="1" data-volume=".14" src="a/bed.wav"></audio>')
    page = f"""<!doctype html><html><head><meta charset="utf-8"><style>{css(L)}</style></head><body>
<div id="stage" data-composition-id="{name}" data-start="0" data-duration="{total}" data-width="{L['W']}" data-height="{L['H']}" data-fps="{FPS}">
{chr(10).join(els)}
<div id="frame"></div>
<div id="brand">{LOGO}<span>Stakethread</span></div>
{chr(10).join(audio)}
</div>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script>
<script>
const tl = gsap.timeline({{paused:true}});
{chr(10).join(js)}
tl.set({{}}, {{}}, {total});
window.__timelines = window.__timelines || {{}}; window.__timelines["{name}"] = tl;
</script></body></html>"""
    (proj / "index.html").write_text(page)
    return proj


def render(proj: Path, out: Path):
    subprocess.run(["npx", "--prefix", "/tmp/hfx", "hyperframes", "render", str(proj), "-o", str(out), "--crf", "14",
                    "--max-bitrate", "20M", "--keyframe-interval", "1", "--fps", str(FPS), "-w", os.environ.get("HF_WORKERS", "4")],
                   check=True, cwd="/tmp/hfx", env={**os.environ, "PUPPETEER_EXECUTABLE_PATH": "/opt/pw-browsers/chromium"})


if __name__ == "__main__":
    shots_dir, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    only = sys.argv[3:]  # optional: names to build
    work = HERE / "build"
    work.mkdir(exist_ok=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    full = ["s1", "s2", "s3", "s4", "s5", "s6", "s7"]
    encode_shots(shots_dir, [s for s in full if (shots_dir / s).exists()], work)
    cuts = {
        "dhaagu-film-9x16": ("9x16", full),
        "dhaagu-film-16x9": ("16x9", full),
        "dhaagu-film-1x1": ("1x1", full),
        "dhaagu-film-15s-9x16": ("9x16", ["s2", "s5", "s6", "s7"]),
    }
    for name, (layout, order) in cuts.items():
        if only and name not in only:
            continue
        proj = build(name, layout, order, {}, work)
        render(proj, out_dir / f"{name}.mp4")
        print("rendered", name)
