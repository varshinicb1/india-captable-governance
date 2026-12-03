"""'ML Dynamic presents' opener shared by the film ads and the reels (HyperFrames + GSAP).

Logo: design/mascot/brand/mldynamic-logo-3d.webp, from mldynamic.com (the company's own site).
Usage: el, css, js, audio = intro(W, H, proj_assets_dir); shift everything else by DURATION.
"""
from __future__ import annotations

import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
DURATION = 2.3  # seconds before the story starts


def intro(W: int, H: int, assets: Path, track: int = 90) -> tuple[str, str, str, list[str]]:
    shutil.copy(HERE / "mldynamic-logo-3d.webp", assets / "mld.webp")
    short = min(W, H)
    logo = int(short * (0.36 if W > H else 0.42))
    name = int(short * 0.052)
    pres = int(short * 0.03)
    el = (
        '<div id="intro"><div id="iglow"></div>'
        f'<img id="ilogo" src="a/mld.webp">'
        '<div id="iname">ML DYNAMIC</div><div id="ipres">presents</div></div>'
    )
    css = f"""
#intro{{position:absolute;inset:0;z-index:50;background:radial-gradient({W}px {H}px at 50% 45%,#0f1a24 0%,#07090c 70%);
  display:flex;flex-direction:column;align-items:center;justify-content:center}}
#iglow{{position:absolute;left:50%;top:44%;width:{logo * 2}px;height:{logo * 2}px;margin:-{logo}px 0 0 -{logo}px;border-radius:50%;
  background:radial-gradient(circle,rgba(53,169,230,.38) 0%,rgba(53,169,230,0) 62%)}}
#ilogo{{width:{logo}px;height:{logo}px;position:relative;filter:drop-shadow(0 {logo // 12}px {logo // 6}px rgba(0,0,0,.5))}}
#iname{{position:relative;margin-top:{int(short * .03)}px;font:700 {name}px 'Inter Display','Inter',sans-serif;letter-spacing:.32em;
  padding-left:.32em;color:#fff}}
#ipres{{position:relative;margin-top:{int(short * .012)}px;font:500 {pres}px 'Inter',sans-serif;letter-spacing:.42em;padding-left:.42em;
  color:rgba(255,255,255,.62);text-transform:lowercase}}
"""
    js = f"""
tl.fromTo("#ilogo", {{scale:.82, autoAlpha:0, filter:"blur(14px)"}}, {{scale:1, autoAlpha:1, filter:"blur(0px)", duration:.9, ease:"power3.out"}}, .05);
tl.fromTo("#iglow", {{scale:.6, autoAlpha:0}}, {{scale:1.05, autoAlpha:1, duration:1.2, ease:"power2.out"}}, .1);
tl.fromTo("#iname", {{autoAlpha:0, letterSpacing:".6em", y:10}}, {{autoAlpha:1, letterSpacing:".32em", y:0, duration:.8, ease:"power3.out"}}, .45);
tl.fromTo("#ipres", {{autoAlpha:0, y:8}}, {{autoAlpha:1, y:0, duration:.6, ease:"power2.out"}}, .85);
tl.to("#ilogo", {{scale:1.04, duration:1.2, ease:"none"}}, .95);
tl.to("#intro", {{autoAlpha:0, duration:.35, ease:"power2.in"}}, {DURATION - 0.35:.2f});
"""
    audio = [
        f'<audio data-start="0.05" data-duration="1" data-track-index="{track}" data-volume=".35" src="a/whoosh.wav"></audio>',
        f'<audio data-start="0.75" data-duration="1" data-track-index="{track + 1}" data-volume=".28" src="a/ding.wav"></audio>',
    ]
    return el, css, js, audio
