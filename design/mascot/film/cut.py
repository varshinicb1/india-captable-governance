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
sys.path.insert(0, str(HERE.parent / "brand"))
import intro as INTRO  # noqa: E402  ("ML Dynamic presents" opener)
from shots import FPS, SHOTS  # noqa: E402

SITE = "stakethread.mldynamic.com"
LOGO = (HERE.parents[2] / "public" / "brand" / "logo.svg").read_text()
TEXT = {
    "s1": dict(hook="Raat ke *11 baje...*", say=None),
    "s2": dict(hook="Bas *ek din* baaki.", say="Kal *deadline* hai?!"),
    "s3": dict(hook="Sab *bikhra* hua", say="*Excel* mein! *WhatsApp* pe! *Email* mein! Sab bikhra!"),
    "s4": dict(hook="Ruko.", say="Ruko! Main *hoon na.*"),
    "s5": dict(hook="*Ek thread.* Sab kuch.", say="Har *share,* har *filing,* har *deadline,* ek thread mein!"),
    "s6": dict(hook="Deadline? *Dekh liya.*", say="Deadline? *Dhaagu* ne dekh liya!"),
    "s7": dict(hook=None, say="*Stakethread.* Teen din free!"),
}
TAIL = 1.2  # seconds the end card holds after the last shot
SFX = {"s1": "pop", "s2": "whoosh", "s3": "pop", "s4": "pop", "s5": "whoosh", "s6": "ding", "s7": "ding"}
LAYOUTS = {
    # vx/vy/vs: where the square film sits. Tall layouts show it as a rounded card over a blurred copy of itself.
    # end: "lift" moves the card up for the end card, "scrim" darkens the film, "side" uses the left panel.
    "9x16": dict(W=1080, H=1920, vx=48, vy=470, vs=984, radius=44, end="lift", lift=-300, lift_s=.78,
                 hook="left:72px;right:72px;top:190px", hook_fs=84, brand="left:72px;top:96px", brand_fs=30,
                 cap_top=1524, cap_fs=54, end_box="left:0;right:0;bottom:150px;text-align:center", end_s=1.0),
    "4x5": dict(W=1080, H=1350, vx=110, vy=300, vs=860, radius=40, end="lift", lift=-140, lift_s=.62,
                hook="left:72px;right:72px;top:150px", hook_fs=60, brand="left:72px;top:64px", brand_fs=26,
                cap_top=1196, cap_fs=44, end_box="left:0;right:0;bottom:84px;text-align:center", end_s=.8),
    "1x1": dict(W=1080, H=1080, vx=0, vy=0, vs=1080, radius=0, end="lift", lift=46, lift_s=.5, lift_x=0,
                hook="left:64px;right:64px;top:84px", hook_fs=60, brand="right:40px;top:34px", brand_fs=26,
                cap_bottom=72, cap_fs=44, end_box="left:0;right:0;bottom:70px;text-align:center", end_s=.75),
    "16x9": dict(W=1920, H=1080, vx=840, vy=0, vs=1080, radius=0, end="side",
                 hook="left:96px;width:670px;top:190px", hook_fs=76, brand="left:96px;bottom:70px", brand_fs=30,
                 cap_side=True, cap_fs=46, end_box="left:96px;width:670px;top:230px;text-align:left", end_s=1.0),
}


def encode_shots(shots_dir: Path, order, work: Path) -> list[tuple[str, float]]:
    out = []
    for s in order:
        mp4 = work / f"{s}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", str(shots_dir / s / "%04d.png"),
                        "-vf", "tpad=stop_mode=clone:stop_duration=1.5",  # spare frames so the last shot can hold under the end card
                        "-c:v", "libx264", "-preset", "slow", "-crf", "10", "-pix_fmt", "yuv420p", str(mp4)], check=True)
        out.append((s, SHOTS[s]["frames"] / FPS))
    return out


def css(L):
    """Type follows DESIGN.md: Inter at ~650 with tight tracking, ink and white, marigold only as a small accent."""
    W, H, vx, vy, vs = L["W"], L["H"], L["vx"], L["vy"], L["vs"]
    tall = L["radius"] > 0
    if L.get("cap_side"):
        cap_box = "left:96px;width:670px;top:600px;text-align:left"
    elif "cap_bottom" in L:
        cap_box = f"left:0;right:0;bottom:{L['cap_bottom']}px;text-align:center"
    else:
        cap_box = f"left:0;right:0;top:{L['cap_top']}px;text-align:center"
    e = L["end_s"]
    fs = L["cap_fs"]
    return f"""
*{{box-sizing:border-box}} html,body{{margin:0;width:{W}px;height:{H}px;overflow:hidden;background:#0d1014}}
#stage{{position:relative;width:{W}px;height:{H}px;overflow:hidden;color:#fff;
  font-family:'Inter Display','Inter',system-ui,sans-serif;-webkit-font-smoothing:antialiased}}
.bg{{position:absolute;left:-12%;top:-12%;width:124%;height:124%;object-fit:cover;visibility:hidden;
  filter:blur(70px) saturate(1.15) brightness(.42)}}
#shade{{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,10,13,.55) 0%,rgba(8,10,13,.08) 30%,rgba(8,10,13,.08) 62%,rgba(8,10,13,.7) 100%)}}
#card{{position:absolute;left:{vx}px;top:{vy}px;width:{vs}px;height:{vs}px;border-radius:{L['radius']}px;overflow:hidden;
  box-shadow:{'0 40px 90px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.08)' if tall else 'none'};transform-origin:50% 0%}}
.shot{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;visibility:hidden}}
#vign{{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 140px rgba(0,0,0,.28);
  {'background:linear-gradient(180deg,rgba(8,10,13,.5) 0%,rgba(8,10,13,0) 26%,rgba(8,10,13,0) 74%,rgba(8,10,13,.45) 100%)' if L['radius'] == 0 and L['end'] != 'side' else ''}}}
.hook{{position:absolute;{L['hook']};text-align:left;font-size:{L['hook_fs']}px;font-weight:680;line-height:1.04;letter-spacing:-.035em;
  visibility:hidden;text-shadow:0 2px 30px rgba(0,0,0,.35);text-wrap:balance}}
.hook::before{{content:'';display:block;width:{L['hook_fs'] * .66:.0f}px;height:6px;border-radius:3px;background:#f2a516;margin-bottom:{L['hook_fs'] * .36:.0f}px}}
.hl{{color:#ffd27a}}
.cap{{position:absolute;{cap_box};visibility:hidden}}
.cap .pill{{display:inline-block;max-width:{'100%' if L.get('cap_side') else '86%'};padding:{fs * .33:.0f}px {fs * .62:.0f}px;border-radius:999px;
  background:rgba(12,14,18,.62);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 0 0 1px rgba(255,255,255,.1);
  font-size:{fs}px;font-weight:620;letter-spacing:-.02em;line-height:1.2}}
.cap .w{{display:inline-block;margin:0 .12em}} .cap .on{{color:#ffd27a}}
#brand{{position:absolute;{L['brand']};display:flex;align-items:center;gap:12px;font-weight:650;font-size:{L['brand_fs']}px;
  letter-spacing:-.01em;color:rgba(255,255,255,.88)}}
#brand svg{{width:{L['brand_fs'] * 1.45:.0f}px;height:{L['brand_fs'] * 1.45:.0f}px;border-radius:10px}}
#end{{position:absolute;visibility:hidden;{L['end_box']}}}
#end .logo svg{{width:{120 * e:.0f}px;height:{120 * e:.0f}px;border-radius:{24 * e:.0f}px;box-shadow:0 16px 40px rgba(0,0,0,.35)}}
#end .word{{margin-top:{18 * e:.0f}px;font-size:{96 * e:.0f}px;font-weight:700;letter-spacing:-.045em;line-height:1}}
#end .tag{{font-size:{38 * e:.0f}px;font-weight:500;letter-spacing:-.01em;color:rgba(255,255,255,.78);margin-top:{14 * e:.0f}px}}
#end .cta{{display:inline-flex;align-items:center;gap:{14 * e:.0f}px;margin-top:{34 * e:.0f}px;padding:{22 * e:.0f}px {44 * e:.0f}px;border-radius:999px;
  background:#fff;color:#11161c;font-size:{38 * e:.0f}px;font-weight:650;letter-spacing:-.015em}}
#end .cta::before{{content:'';width:{14 * e:.0f}px;height:{14 * e:.0f}px;border-radius:50%;background:#f2a516}}
#end .url{{margin-top:{22 * e:.0f}px;font-size:{32 * e:.0f}px;font-weight:550;color:rgba(255,255,255,.7)}}
#endscrim{{position:absolute;inset:0;visibility:hidden;background:linear-gradient(180deg,rgba(8,10,13,0) 25%,rgba(8,10,13,.85) 75%)}}
"""


def build(name: str, layout: str, order: list[str], clips: dict, work: Path) -> Path:
    L = LAYOUTS[layout]
    proj = work / name
    if proj.exists():
        shutil.rmtree(proj)
    (proj / "a").mkdir(parents=True)
    for f in ("bed.wav", "pop.wav", "whoosh.wav", "ding.wav"):
        shutil.copy(HERE.parent / "reels" / "audio" / f, proj / "a" / f)
    els, js, audio, bgs, shots = [], [], [], [], []
    i_el, i_css, i_js, i_audio = INTRO.intro(L["W"], L["H"], proj / "a")
    js.append(i_js)
    audio += i_audio
    t = INTRO.DURATION
    for i, s in enumerate(order):
        dur = SHOTS[s]["frames"] / FPS
        vdur = dur + (TAIL if i == len(order) - 1 else 0)
        shutil.copy(work / f"{s}.mp4", proj / "a" / f"{s}.mp4")
        bgs.append(f'<video class="bg" id="b{s}" src="a/{s}.mp4" data-start="{t:.3f}" data-duration="{vdur:.3f}" data-track-index="{20 + i}" muted playsinline></video>')
        shots.append(f'<video class="shot" id="v{s}" src="a/{s}.mp4" data-start="{t:.3f}" data-duration="{vdur:.3f}" data-track-index="{2 + i}" muted playsinline></video>')
        last = i == len(order) - 1
        for v in (f"#v{s}", f"#b{s}"):
            js.append(f'tl.set("{v}", {{visibility:"visible"}}, {t:.3f});')
            if not last:  # the last shot holds its final frame under the end card
                js.append(f'tl.set("{v}", {{visibility:"hidden"}}, {t + dur:.3f});')
        if i:
            js.append(f'tl.fromTo("#v{s}", {{scale:1.04}}, {{scale:1, duration:.4, ease:"power2.out"}}, {t:.3f});')
        audio.append(f'<audio data-start="{t + 0.01:.3f}" data-duration="1" data-track-index="{40 + i}" data-volume=".4" src="a/{SFX[s]}.wav"></audio>')
        txt = TEXT[s]
        if txt["hook"] and s != "s7":
            hid = f"h{s}"
            els.append(f'<div class="hook" id="{hid}">{R.hl(txt["hook"])}</div>')
            js.append(f'tl.fromTo("#{hid}", {{autoAlpha:0, y:24}}, {{autoAlpha:1, y:0, duration:.45, ease:"power3.out"}}, {t + 0.05:.3f});')
            js.append(f'tl.to("#{hid}", {{autoAlpha:0, duration:.2}}, {t + dur - 0.2:.3f});')
        vo = SHOTS[s]["vo"]
        if vo:
            wav, off = vo
            shutil.copy(HERE / "vo" / wav, proj / "a" / wav)
            d, _ = R.wav_info(HERE / "vo" / wav)
            audio.append(f'<audio data-start="{t + off:.3f}" data-duration="{d:.3f}" data-track-index="{10 + i}" data-volume="1" src="a/{wav}"></audio>')
            words = R.stt_words(HERE / "vo" / wav, "hi-IN")
            chunks = R.chunk_words(txt["say"], max_chars=22 if L.get("cap_side") else 20)
            s0, s1 = (words[0]["start"], words[-1]["end"]) if words else (0, d)
            total = sum(len(" ".join(x for x, _ in c)) for c in chunks) or 1
            acc = 0
            if s == "s7":
                chunks = []  # the end card already says it; captions would sit on top of it
            for ci, ch in enumerate(chunks):
                cs = t + off + s0 + (s1 - s0) * acc / total
                n = len(" ".join(x for x, _ in ch))
                ce = t + off + s0 + (s1 - s0) * (acc + n) / total
                acc += n
                cid = f"c{s}_{ci}"
                spans = "".join(f'<span class="w{" on" if h else ""}">{html.escape(w)}</span>' for w, h in ch)
                els.append(f'<div class="cap" id="{cid}"><span class="pill">{spans}</span></div>')
                js.append(f'tl.fromTo("#{cid}", {{autoAlpha:0, y:14}}, {{autoAlpha:1, y:0, duration:.18, ease:"power2.out"}}, {cs:.3f});')
                js.append(f'tl.set("#{cid}", {{autoAlpha:0}}, {max(ce, cs + 0.3):.3f});')
        if s == "s7":
            els.append(
                f'<div id="end"><div class="logo">{LOGO}</div><div class="word">Stakethread</div>'
                f'<div class="tag">Cap table, filings, registers. Ek thread mein.</div>'
                f'<div class="cta">3 din free · link in bio</div><div class="url">{SITE}</div></div>'
            )
            if L["end"] == "lift":
                js.append(f'tl.to("#card", {{y:{L["lift"]}, scale:{L["lift_s"]}, borderRadius:{max(L["radius"], 48)}, duration:.7, ease:"power3.inOut"}}, {t + 0.1:.3f});')
            if L["end"] == "scrim":
                js.append(f'tl.fromTo("#endscrim", {{autoAlpha:0}}, {{autoAlpha:1, duration:.5}}, {t + 0.2:.3f});')
            js.append(f'tl.fromTo("#end", {{autoAlpha:0, y:40}}, {{autoAlpha:1, y:0, duration:.6, ease:"power3.out"}}, {t + 0.45:.3f});')
            js.append(f'tl.from("#end .cta", {{y:16, autoAlpha:0, duration:.4, ease:"power2.out"}}, {t + 0.9:.3f});')
        t += dur
    total = round(t + TAIL, 3)
    audio.append(f'<audio data-start="0" data-duration="{total}" data-track-index="1" data-volume=".14" src="a/bed.wav"></audio>')
    page = f"""<!doctype html><html><head><meta charset="utf-8"><style>{css(L)}{i_css}</style></head><body>
<div id="stage" data-composition-id="{name}" data-start="0" data-duration="{total}" data-width="{L['W']}" data-height="{L['H']}" data-fps="{FPS}">
{chr(10).join(bgs)}
<div id="shade"></div>
<div id="card">{chr(10).join(shots)}<div id="vign"></div></div>
<div id="endscrim"></div>
{chr(10).join(els)}
<div id="brand">{LOGO}<span>Stakethread</span></div>
{i_el}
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
        **{f"dhaagu-film-{k}": (k, full) for k in LAYOUTS},
        "dhaagu-film-15s-9x16": ("9x16", ["s2", "s5", "s6", "s7"]),
    }
    for name, (layout, order) in cuts.items():
        if only and name not in only:
            continue
        proj = build(name, layout, order, {}, work)
        render(proj, out_dir / f"{name}.mp4")
        print("rendered", name)
