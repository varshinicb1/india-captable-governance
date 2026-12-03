"""Build a 9:16 Instagram reel as a HyperFrames composition, then render it to MP4.

    python3 build_reel.py r1            # build + render reel r1 from reels_spec.py
    python3 build_reel.py r1 --still 3  # build and save a still at t=3s (no render)

Pipeline per beat: Sarvam TTS (bulbul:v4-flash) -> Sarvam STT (saaras:v4, word timestamps,
translit) for caption timing -> RMS envelope for lip-sync -> HTML + GSAP timeline -> HyperFrames.
"""
from __future__ import annotations

import base64
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
BLENDER = os.environ.get("BLENDER", "blender")
SITE = "stakethread.mldynamic.com"
sys.path.insert(0, str(REPO / "design" / "mascot"))
import dhaagu  # noqa: E402
from reels_spec import REELS  # noqa: E402
sys.path.insert(0, str(REPO / "design" / "mascot" / "brand"))
import intro as INTRO  # noqa: E402  ("ML Dynamic presents" opener)

FPS = 30
W, H = 1080, 1920

# Every reel is authored on the 1080x1920 grid. Other sizes move the card panel (all cards in one box, scaled),
# the mascot positions, the headline, captions and end card. pan: (scale, x, y) applied to the card panel.
LAYOUTS = {
    "9x16": dict(W=1080, H=1920, pan=(1, 0, 0), hook="left:70px;right:70px;top:230px;text-align:center", hook_fs=88,
                 cap="left:0;right:0;top:1520px", cap_fs=56, end="left:0;right:0;top:300px", end_s=1, wm="right:46px;top:120px",
                 pos={"center": (540, 1000, 1.3), "corner": (230, 1250, .72), "low": (540, 1080, 1.15), "end": (540, 1330, .8)}),
    "4x5": dict(W=1080, H=1350, pan=(.84, 86, -150), hook="left:70px;right:70px;top:120px;text-align:center", hook_fs=70,
                cap="left:0;right:0;bottom:64px", cap_fs=46, end="left:0;right:0;top:80px", end_s=.72, wm="right:40px;top:44px",
                pos={"center": (540, 700, 1.0), "corner": (200, 980, .52), "low": (540, 760, .9), "end": (540, 1010, .52)}),
    "1x1": dict(W=1080, H=1080, pan=(.78, 119, -226), hook="left:70px;right:70px;top:84px;text-align:center", hook_fs=58,
                cap="left:0;right:0;bottom:48px", cap_fs=42, end="left:0;right:0;top:50px", end_s=.6, wm="right:36px;top:30px",
                pos={"center": (540, 560, .8), "corner": (170, 800, .42), "low": (540, 600, .74), "end": (540, 850, .38)}),
    "16x9": dict(W=1920, H=1080, pan=(.86, 860, -274), hook="left:110px;width:820px;top:150px;text-align:left", hook_fs=76,
                 cap="left:0;right:0;bottom:60px", cap_fs=46, end="left:80px;width:1080px;top:150px", end_s=.84, wm="right:46px;top:40px",
                 pos={"center": (1320, 560, 1.05), "corner": (470, 640, .9), "low": (1320, 600, 1.0), "end": (1460, 560, .95)}),
}
CACHE = HERE / "cache"
CACHE.mkdir(exist_ok=True)
KEY = os.environ.get("SARVAM_API_KEY", "")


# ---------------------------------------------------------------- Sarvam
def _tts_once(text, speaker, lang, pace, temperature, out: Path) -> None:
    body = json.dumps(
        {"text": text, "target_language_code": lang, "speaker": speaker, "model": "bulbul:v4-flash",
         "pace": pace, "speech_sample_rate": 44100, "temperature": temperature}
    ).encode()
    req = urllib.request.Request(
        "https://api.sarvam.ai/text-to-speech", data=body,
        headers={"api-subscription-key": KEY, "Content-Type": "application/json"},
    )
    r = json.load(urllib.request.urlopen(req, timeout=120))
    raw = out.with_suffix(".raw.wav")
    raw.write_bytes(base64.b64decode("".join(r["audios"])))
    # trim leading/trailing silence so beats stay tight
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-af",
                    "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,"
                    # tighten long pauses inside the line to ~0.16 s so the reel keeps moving
                    "silenceremove=stop_periods=-1:stop_duration=0.24:stop_threshold=-42dB:stop_silence=0.16,apad=pad_dur=0.05",
                    str(out)], check=True)
    raw.unlink()


def tts(text: str, speaker: str, lang: str, pace: float) -> Path:
    """Sarvam TTS with a sanity check: the clip must be a plausible length and the
    transcript must share most words with the script, otherwise it is regenerated."""
    spoken = text.replace("Stakethread", "Stake thread")
    h = hashlib.sha1(f"{spoken}|{speaker}|{lang}|{pace}|v4".encode()).hexdigest()[:16]
    out = CACHE / f"vo-{h}.wav"
    if out.exists():
        return out
    want = set(re.findall(r"[a-z]+", spoken.lower()))
    best = None
    for attempt, temp in enumerate((0.8, 0.75, 0.65, 0.55)):  # expressive first, steadier on retry
        _tts_once(spoken, speaker, lang, pace, temp, out)
        dur, _ = wav_info(out)
        max_dur = len(spoken) / 9 + 1.5
        got = set(re.findall(r"[a-z]+", " ".join(w["text"] for w in stt_words(out, lang, cache=False)).lower()))
        overlap = len(want & got) / len(want) if want else 1.0  # Devanagari-only lines have no Latin words to compare
        print(f"  tts try {attempt}: {dur:.1f}s (max {max_dur:.1f}), word match {overlap:.0%}")
        if dur <= max_dur and overlap >= 0.5:
            return out
        if best is None or overlap > best[0]:
            best = (overlap, out.read_bytes())
    out.write_bytes(best[1])
    print("  warning: kept best attempt for:", text)
    return out


def stt_words(wav: Path, lang: str, cache: bool = True) -> list[dict]:
    out = wav.with_suffix(".words.json")
    if cache and out.exists():
        return json.loads(out.read_text())
    res = subprocess.run(
        ["curl", "-sS", "https://api.sarvam.ai/speech-to-text", "-H", f"api-subscription-key: {KEY}",
         "-F", f"file=@{wav};type=audio/wav", "--form-string", "model=saaras:v4", "--form-string", "mode=translit",
         "--form-string", "timestamp_granularity=word", "--form-string", f"language_code={lang}"],
        capture_output=True, text=True, check=True,
    ).stdout
    words = json.loads(res).get("words", [])
    if cache:
        out.write_text(json.dumps(words))
    return words


def wav_info(p: Path) -> tuple[float, np.ndarray]:
    with wave.open(str(p)) as w:
        n, sr, ch = w.getnframes(), w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(n), dtype="<i2").astype(np.float32) / 32768
    if ch > 1:
        x = x.reshape(-1, ch).mean(1)
    hop = sr // FPS
    env = np.array([np.sqrt(np.mean(x[i:i + hop] ** 2)) for i in range(0, len(x), hop)])
    return n / sr, env / max(env.max(), 1e-6)


# ---------------------------------------------------------------- mascot frames
def mascot_variants(look_name: str, outdir: Path) -> dict[str, str]:
    base = next(l for l in dhaagu.LOOKS if l.name == look_name)
    import copy
    variants = {"base": base}
    talk = copy.deepcopy(base)
    talk.mouth = "o" if base.mouth in ("o", "wobble", "flat", "small", "smirk") else "grin"
    if base.mouth == "grin":
        talk.mouth = "o"
    variants["talk"] = talk
    if base.eyes in ("open", "wide", "side", "star", "tear", "heart"):
        blink = copy.deepcopy(base)
        blink.eyes = "closed"
        variants["blink"] = blink
    files = {}
    for k, look in variants.items():
        # 3D Dhaagu (design/mascot/3d/dhaagu3d.py), cached per look + mouth + eyes
        png = CACHE / f"m3d-{look_name}-{look.mouth}-{look.eyes}.png"
        if not png.exists():
            subprocess.run(
                [BLENDER, "-b", "-P", str(REPO / "design" / "mascot" / "3d" / "dhaagu3d.py"), "--",
                 "--look", look_name, "--mouth", look.mouth, "--eyes", look.eyes, "--out", str(png),
                 "--size", os.environ.get("REEL_MASCOT_SIZE", "768"), "--samples", os.environ.get("REEL_MASCOT_SAMPLES", "64")],
                check=True, stdout=subprocess.DEVNULL,
            )
        fn = f"m-{look_name}-{k}.png"
        shutil.copy(png, outdir / fn)
        files[k] = fn
    return files


# ---------------------------------------------------------------- captions
def chunk_words(text: str, max_chars=20, max_words=4) -> list[list[tuple[str, bool]]]:
    """Split into caption chunks of (word, highlighted) pairs; *a b* marks highlighted words."""
    toks, on = [], False
    for w in text.split():
        start = w.startswith("*")
        if start:
            on = True
        clean = w.replace("*", "")
        toks.append((clean, on))
        if w.endswith("*") or w.endswith("*.") or w.endswith("*,") or w.endswith("*?") or (w.count("*") == 2):
            on = False
    chunks, cur = [], []
    for w, h in toks:
        if cur and (len(" ".join(x for x, _ in cur + [(w, h)])) > max_chars or len(cur) >= max_words):
            chunks.append(cur)
            cur = []
        cur.append((w, h))
        if re.search(r"[.?!,]$", w) and len(" ".join(x for x, _ in cur)) > 8:
            chunks.append(cur)
            cur = []
    if cur:
        chunks.append(cur)
    return chunks


def hl(text: str) -> str:
    """*word* -> highlighted span."""
    t = html.escape(text)
    return re.sub(r"\*(.+?)\*", r'<span class="hl">\1</span>', t)


# ---------------------------------------------------------------- build
def build(rid: str, layout: str = "9x16") -> tuple[Path, float]:
    spec = REELS[rid]
    LY = LAYOUTS[layout]
    name = f"{rid}-{layout}"
    proj = HERE / "build" / name
    if proj.exists():
        shutil.rmtree(proj)
    (proj / "a").mkdir(parents=True)
    for f in ("bed.wav", "pop.wav", "whoosh.wav", "ding.wav"):
        shutil.copy(HERE / "audio" / f, proj / "a" / f)
    voice = spec["voice"]
    els, js, audio = [], [], []
    cards = []
    i_el, i_css, i_js, i_audio = INTRO.intro(LY["W"], LY["H"], proj / "a")
    js.append(i_js)
    audio += i_audio
    m_imgs = {}
    t = INTRO.DURATION
    flips = []  # (time, img_id) mascot frame to show
    layout_moves = []
    for bi, beat in enumerate(spec["beats"]):
        say = beat.get("say", "")
        pre = beat.get("pre", 0.25)
        if say:
            wav = tts(beat.get("spoken", say), beat.get("speaker", voice["speaker"]), voice["lang"], beat.get("pace", voice["pace"]))
            dur, env = wav_info(wav)
            words = stt_words(wav, voice["lang"])
            shutil.copy(wav, proj / "a" / f"vo{bi}.wav")
        else:
            dur, env, words = beat.get("hold", 1.5), np.zeros(1), []
        start = t
        vo_at = start + pre
        end = vo_at + dur + beat.get("post", 0.15)
        if say:
            audio.append(f'<audio id="vo{bi}" data-start="{vo_at:.3f}" data-duration="{dur:.3f}" data-track-index="{10 + bi}" data-volume="1" src="a/vo{bi}.wav"></audio>')
        if beat.get("sfx"):
            sfx = beat["sfx"]
            audio.append(f'<audio data-start="{start + 0.02:.3f}" data-duration="1" data-track-index="{40 + bi}" data-volume="{0.5 if sfx != "ding" else 0.45}" src="a/{sfx}.wav"></audio>')

        # backgrounds
        js.append(f'tl.to("#bg-dark", {{autoAlpha: {1 if beat.get("bg") == "dark" else 0}, duration: .35}}, {start:.3f});')
        # hook / headline
        if beat.get("hook"):
            hid = f"hook{bi}"
            els.append(f'<div class="hook{' dk' if beat.get('bg') == 'dark' else ''}" id="{hid}">{hl(beat["hook"])}</div>')
            js.append(f'tl.fromTo("#{hid}", {{autoAlpha:0, y:28}}, {{autoAlpha:1, y:0, duration:.5, ease:"power3.out"}}, {start:.3f});')
            js.append(f'tl.to("#{hid}", {{autoAlpha:0, y:-30, duration:.25}}, {end - 0.22:.3f});')
        # card
        card = beat.get("card")
        if card:
            cid = f"card{bi}"
            kind = card["kind"]
            if kind == "phone":
                shutil.copy(card["img"], proj / "a" / f"shot{bi}.png")
                cards.append(f'<div class="card phone" id="{cid}"><img src="a/shot{bi}.png"></div>')
            elif kind == "notif":
                cards.append(
                    f'<div class="card notif" id="{cid}"><div class="ni"><div class="nicon">{BUBBLE}</div><div class="napp">{html.escape(card["app"])}</div><div class="ntime">now</div></div>'
                    f'<div class="ntitle">{html.escape(card["title"])}</div><div class="nbody">{hl(card["body"])}</div></div>'
                )
            elif kind == "stamp":
                cards.append(f'<div class="card stamp" id="{cid}"><div class="big">{hl(card["big"])}</div><div class="small">{hl(card.get("small", ""))}</div></div>')
            elif kind == "files":
                rows = "".join(f'<div class="frow"><span class="xl">X</span>{html.escape(f)}</div>' for f in card["files"])
                cards.append(f'<div class="card files" id="{cid}">{rows}</div>')
            elif kind == "list":
                rows = "".join(f'<div class="lrow"><span class="dot {c}"></span><span>{hl(x)}</span></div>' for x, c in card["items"])
                cards.append(f'<div class="card list" id="{cid}"><div class="ltitle">{hl(card.get("title", ""))}</div>{rows}</div>')
            js.append(f'tl.fromTo("#{cid}", {{autoAlpha:0, y:260, rotation:{card.get("rot", 3)}}}, {{autoAlpha:1, y:0, rotation:{card.get("rot2", 0)}, duration:.55, ease:"back.out(1.6)"}}, {start + 0.05:.3f});')
            if kind == "files":
                js.append(f'tl.from("#{cid} .frow", {{autoAlpha:0, x:-80, stagger:.12, duration:.3}}, {start + 0.3:.3f});')
            if kind == "list":
                js.append(f'tl.from("#{cid} .lrow", {{autoAlpha:0, x:60, stagger:.18, duration:.3}}, {start + 0.35:.3f});')
            if kind == "phone":
                js.append(f'tl.fromTo("#{cid} img", {{y:0}}, {{y:{card.get("scroll", 0)}, duration:{max(0.1, end - start - 0.8):.2f}, ease:"sine.inOut"}}, {start + 0.6:.3f});')
            js.append(f'tl.to("#{cid}", {{autoAlpha:0, y:120, duration:.25}}, {end - 0.2:.3f});')

        # mascot
        look = beat.get("look")
        if look:
            if look not in m_imgs:
                m_imgs[look] = mascot_variants(look, proj / "a")
            v = m_imgs[look]
            frames = int(round((end - start) * FPS))
            prev = None
            for f in range(frames):
                tt = start + f / FPS
                state = "base"
                k = int(round((tt - vo_at) * FPS))
                if say and 0 <= k < len(env) and env[k] > 0.22 and (k // 3) % 2 == 0:
                    state = "talk"
                elif "blink" in v and (f % 96) in (60, 61, 62):
                    state = "blink"
                if state != prev:
                    flips.append((tt, f"{look}-{state}"))
                    prev = state
            pos = beat.get("pos", "center" if not card else "corner")
            layout_moves.append((start, pos))
            js.append(f'tl.fromTo("#mi", {{scaleX:1.12, scaleY:.88}}, {{scaleX:1, scaleY:1, duration:.5, ease:"elastic.out(1.1,.4)"}}, {start:.3f});')
            if beat.get("shake"):
                js.append(f'tl.fromTo("#mi", {{x:-14}}, {{x:14, duration:.06, repeat:9, yoyo:true, ease:"none"}}, {start + 0.1:.3f}); tl.set("#mi", {{x:0}}, {start + 0.72:.3f});')
            if beat.get("jump"):
                js.append(f'tl.to("#mi", {{y:-120, duration:.28, ease:"power2.out", yoyo:true, repeat:1}}, {start + 0.05:.3f});')

        # captions (word-timed from STT)
        if say and beat.get("captions", True):
            ctext = beat.get("caption", say)
            chunks = chunk_words(ctext)
            if words:
                s0, s1 = words[0]["start"], words[-1]["end"]
            else:
                s0, s1 = 0, dur
            total = sum(len(" ".join(x for x, _ in c)) for c in chunks) or 1
            acc = 0
            for ci, ch in enumerate(chunks):
                cs = vo_at + s0 + (s1 - s0) * acc / total
                L = len(" ".join(x for x, _ in ch))
                ce = vo_at + s0 + (s1 - s0) * (acc + L) / total
                acc += L
                capid = f"cap{bi}_{ci}"
                spans = "".join(f'<span class="w{" on" if h else ""}">{html.escape(w)}</span>' for w, h in ch)
                els.append(f'<div class="cap" id="{capid}"><span class="pill">{spans}</span></div>')
                js.append(f'tl.fromTo("#{capid}", {{autoAlpha:0, y:14}}, {{autoAlpha:1, y:0, duration:.18, ease:"power2.out"}}, {cs:.3f});')
                js.append(f'tl.set("#{capid}", {{autoAlpha:0}}, {max(ce, cs + 0.3):.3f});')
        t = end

    # end card
    endc = spec.get("end")
    if endc:
        start = t
        logo = (REPO / "public" / "brand" / "logo.svg").read_text()
        els.append(
            f'<div id="endcard"><div class="logo">{logo}</div><div class="word">Stakethread</div>'
            f'<div class="tag">{hl(endc["tag"])}</div><div class="cta">{hl(endc["cta"])}</div><div class="url">{SITE}</div></div>'
        )
        js.append(f'tl.to("#bg-dark", {{autoAlpha:0, duration:.3}}, {start:.3f});')
        js.append(f'tl.fromTo("#endcard", {{autoAlpha:0, y:50}}, {{autoAlpha:1, y:0, duration:.6, ease:"power3.out"}}, {start:.3f});')
        js.append(f'tl.from("#endcard .cta", {{y:16, autoAlpha:0, duration:.45, ease:"power2.out"}}, {start + 0.5:.3f});')
        layout_moves.append((start, "end"))
        if endc.get("look"):
            look = endc["look"]
            if look not in m_imgs:
                m_imgs[look] = mascot_variants(look, proj / "a")
            flips.append((start, f"{look}-base"))
        if endc.get("say"):
            wav = tts(endc.get("spoken", endc["say"]), voice["speaker"], voice["lang"], voice["pace"])
            d, _ = wav_info(wav)
            shutil.copy(wav, proj / "a" / "voend.wav")
            audio.append(f'<audio data-start="{start + 0.3:.3f}" data-duration="{d:.3f}" data-track-index="9" data-volume="1" src="a/voend.wav"></audio>')
            t = start + 0.3 + d + 1.2
        else:
            t = start + 2.8
        audio.append(f'<audio data-start="{start:.3f}" data-duration="1" data-track-index="8" data-volume=".45" src="a/ding.wav"></audio>')

    total = round(t, 2)
    audio.append(f'<audio data-start="0" data-duration="{total}" data-track-index="1" data-volume="{spec.get("bed", 0.16)}" src="a/bed.wav"></audio>')

    # mascot images + flips
    imgs = []
    for look, v in m_imgs.items():
        for k, fn in v.items():
            vis = ' style="visibility:visible;opacity:1"' if flips and flips[0][1] == f"{look}-{k}" else ""
            imgs.append(f'<img class="mf" id="mf-{look}-{k}" src="a/{fn}"{vis}>')
    for i, (tt, key) in enumerate(flips):
        js.append(f'tl.set(".mf", {{autoAlpha:0}}, {tt:.3f}); tl.set("#mf-{key}", {{autoAlpha:1}}, {tt:.3f});')
    # layout positions for the mascot wrapper
    POS = {k: dict(x=v[0], y=v[1], s=v[2]) for k, v in LY["pos"].items()}
    POS["right"] = POS["corner"]
    for tt, pos in layout_moves:
        p = POS[pos]
        js.append(f'tl.to("#m", {{x:{p["x"] - 360}, y:{p["y"] - 360}, scale:{p["s"]}, duration:.5, ease:"back.out(1.4)"}}, {tt:.3f});')
    # idle bob across the whole reel
    js.append(f'tl.fromTo("#mb", {{y:0}}, {{y:-14, duration:.45, ease:"sine.inOut", yoyo:true, repeat:{int(total / 0.45)}}}, 0);')
    js.append('tl.set("#m", {autoAlpha:1}, 0);')
    if spec["beats"][0].get("bg") == "dark":
        js.insert(0, 'tl.set("#bg-dark", {autoAlpha:1}, 0);')

    first = POS[layout_moves[0][1]] if layout_moves else POS["center"]
    ps, px, py = LY["pan"]
    page = TEMPLATE.format(
        rid=name, total=total, W=LY["W"], H=LY["H"], css=css(LY) + i_css, intro=i_el,
        cards="\n".join(cards), pan=f"transform:translate({px}px,{py}px) scale({ps})",
        els="\n".join(els), imgs="\n".join(imgs), audio="\n".join(audio), js="\n".join(js),
        mx=first["x"] - 360, my=first["y"] - 360, ms=first["s"],
        darkinit="opacity:1;visibility:visible" if spec["beats"][0].get("bg") == "dark" else "",
        watermark=html.escape(spec.get("handle", "@stakethread")),
    )
    (proj / "index.html").write_text(page)
    return proj, total


BUBBLE = ('<svg viewBox="0 0 24 24" width="30" height="30"><path fill="#fff" d="M12 3C7 3 3 6.6 3 11c0 2.2 1 4.2 2.7 5.6L5 21l4.3-2.3c.9.2 1.8.3 2.7.3 '
          '5 0 9-3.6 9-8s-4-8-9-8z"/></svg>')


def css(L: dict) -> str:
    """Type follows DESIGN.md: Inter ~650 with tight tracking, ink on paper, marigold only as a small accent."""
    W_, H_ = L["W"], L["H"]
    fs, cf, e = L["hook_fs"], L["cap_fs"], L["end_s"]
    return f"""
*{{box-sizing:border-box}} html,body{{margin:0;width:{W_}px;height:{H_}px;overflow:hidden;background:#ece9e2}}
#stage{{position:relative;width:{W_}px;height:{H_}px;overflow:hidden;font-family:'Inter Display','Inter',system-ui,sans-serif;color:#141b22;
  -webkit-font-smoothing:antialiased}}
.bg{{position:absolute;inset:0}}
#bg-light{{background:radial-gradient(70% 45% at 82% 10%,rgba(255,214,140,.75) 0%,rgba(255,214,140,0) 70%),
  radial-gradient(70% 45% at 8% 92%,rgba(246,205,186,.8) 0%,rgba(246,205,186,0) 70%),#efece6}}
#bg-dark{{background:radial-gradient(70% 45% at 82% 8%,rgba(242,165,22,.22) 0%,rgba(242,165,22,0) 70%),
  radial-gradient(70% 45% at 8% 95%,rgba(229,72,77,.16),rgba(229,72,77,0) 70%),#0f1419;opacity:0;visibility:hidden}}
#bg-light:after{{content:"";position:absolute;inset:0;background:repeating-linear-gradient(180deg,transparent 0 63px,rgba(20,27,34,.045) 63px 64px)}}
#bg-dark:after{{content:"";position:absolute;inset:0;background:repeating-linear-gradient(180deg,transparent 0 63px,rgba(255,255,255,.035) 63px 64px)}}
.hook{{position:absolute;{L["hook"]};font-weight:680;font-size:{fs}px;line-height:1.04;letter-spacing:-.035em;visibility:hidden;color:#141b22;text-wrap:balance}}
.hook::before{{content:'';display:block;width:{fs * .66:.0f}px;height:6px;border-radius:3px;background:#f2a516;margin:0 {'auto' if 'center' in L['hook'] else '0'} {fs * .34:.0f}px}}
.hook.dk{{color:#fff}}
.hl{{background:linear-gradient(transparent 70%,rgba(242,165,22,.5) 70%,rgba(242,165,22,.5) 90%,transparent 90%);padding:0 .04em}}
.dk .hl{{background:none;color:#ffd27a}}
#m{{position:absolute;left:0;top:0;width:720px;height:720px;transform-origin:50% 50%}}
#mb,#mi{{position:absolute;inset:0;transform-origin:50% 88%}}
.mf{{position:absolute;inset:0;width:720px;height:720px;visibility:hidden;opacity:0}}
#mi img{{filter:drop-shadow(0 26px 30px rgba(13,21,29,.18))}}
.cap{{position:absolute;{L["cap"]};text-align:center;visibility:hidden;z-index:5}}
.cap .pill{{display:inline-block;max-width:86%;padding:{cf * .32:.0f}px {cf * .62:.0f}px;border-radius:999px;background:rgba(16,20,26,.78);
  backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 10px 30px rgba(0,0,0,.18),0 0 0 1px rgba(255,255,255,.08);
  color:#fff;font-size:{cf}px;font-weight:620;letter-spacing:-.02em;line-height:1.2}}
.cap .w{{display:inline-block;margin:0 .12em}} .cap .on{{color:#ffd27a}}
#panel{{position:absolute;left:0;top:0;width:1080px;height:1920px;transform-origin:0 0}}
.card{{position:absolute;visibility:hidden}}
.phone{{left:400px;top:470px;width:600px;height:1010px;border-radius:64px;overflow:hidden;border:12px solid #141b22;background:#fff;box-shadow:0 40px 90px rgba(13,21,29,.3)}}
.phone img{{width:100%;display:block}}
.notif{{left:70px;right:70px;top:560px;padding:34px 40px;border-radius:44px;background:rgba(255,255,255,.9);backdrop-filter:blur(30px);box-shadow:0 30px 80px rgba(0,0,0,.3);color:#141b22}}
.ni{{display:flex;align-items:center;gap:16px;font-size:30px;color:#5b6570}}.nicon{{width:54px;height:54px;border-radius:14px;background:#25d366;display:grid;place-items:center}}.napp{{font-weight:650;flex:1}}
.ntitle{{font-weight:700;font-size:42px;margin-top:18px;letter-spacing:-.02em}}.nbody{{font-size:44px;line-height:1.22;margin-top:8px;font-weight:450;letter-spacing:-.01em}}
.stamp{{left:90px;right:90px;top:560px;text-align:center;padding:44px;border-radius:44px;background:#fff;border:6px solid #e5484d;box-shadow:0 30px 70px rgba(229,72,77,.22)}}
.stamp .big{{font-size:140px;font-weight:700;color:#e5484d;letter-spacing:-.05em;line-height:1}}.stamp .small{{font-size:44px;font-weight:550;margin-top:16px;color:#141b22}}
.files{{left:110px;right:110px;top:540px;padding:26px;border-radius:40px;background:#fff;box-shadow:0 30px 70px rgba(0,0,0,.2)}}
.frow{{display:flex;align-items:center;gap:20px;font-size:40px;font-weight:550;padding:16px 10px;border-bottom:1px solid #eceae6;color:#141b22;letter-spacing:-.01em}}
.frow:last-child{{border:none;color:#e5484d}}.xl{{width:56px;height:56px;border-radius:12px;background:#1d6f42;color:#fff;font-weight:700;display:grid;place-items:center;font-size:30px;flex:none}}
.list{{left:80px;right:80px;top:520px;padding:40px 44px;border-radius:44px;background:rgba(255,255,255,.94);box-shadow:0 30px 70px rgba(0,0,0,.2)}}
.ltitle{{font-size:38px;font-weight:600;margin-bottom:16px;color:#5b6570}}.lrow{{display:flex;gap:22px;align-items:center;font-size:48px;font-weight:620;padding:14px 0;letter-spacing:-.02em}}
.dot{{width:26px;height:26px;border-radius:50%;flex:none}}.dot.r{{background:#e5484d}}.dot.a{{background:#f2a516}}.dot.g{{background:#2f9e6b}}
#endcard{{position:absolute;{L["end"]};text-align:center;visibility:hidden;transform:scale({e});transform-origin:50% 0}}
#endcard .logo svg{{width:180px;height:180px;border-radius:40px;box-shadow:0 20px 50px rgba(13,21,29,.18)}}
#endcard .word{{font-size:120px;font-weight:700;letter-spacing:-.05em;margin-top:22px;line-height:1}}
#endcard .tag{{font-size:48px;font-weight:500;color:#3b4652;margin:20px 90px 0;line-height:1.2;letter-spacing:-.015em;text-wrap:balance}}
#endcard .tag .hl{{background:none;color:#141b22;font-weight:650}}
#endcard .cta{{display:inline-flex;align-items:center;gap:16px;margin-top:44px;padding:26px 52px;border-radius:999px;background:#141b22;color:#fff;font-size:44px;font-weight:650;letter-spacing:-.015em}}
#endcard .cta::before{{content:'';width:16px;height:16px;border-radius:50%;background:#f2a516}}
#endcard .cta .hl{{background:none;color:#fff}}
#endcard .url{{margin-top:26px;font-size:38px;font-weight:550;color:#3b4652;letter-spacing:-.01em}}
#wm{{position:absolute;{L["wm"]};font:600 28px Inter;color:rgba(128,128,128,.7);letter-spacing:-.01em}}
"""


TEMPLATE = """<!doctype html><html><head><meta charset="utf-8"><style>{css}</style></head><body>
<div id="stage" data-composition-id="{rid}" data-start="0" data-duration="{total}" data-width="{W}" data-height="{H}">
<div class="bg" id="bg-light"></div><div class="bg" id="bg-dark" style="{darkinit}"></div>
<div id="panel" style="{pan}">{cards}</div>
<div id="m" style="transform:translate({mx}px,{my}px) scale({ms})"><div id="mb"><div id="mi">{imgs}</div></div></div>
{els}
<div id="wm">{watermark}</div>
{intro}
{audio}
</div>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script>
<script>
const tl = gsap.timeline({{paused:true}});
{js}
tl.set({{}}, {{}}, {total});
window.__timelines = window.__timelines || {{}}; window.__timelines["{rid}"] = tl;
</script></body></html>"""


def still(proj: Path, rid: str, ts: list[float]) -> None:
    js = """
const { chromium } = require('playwright');
(async () => { const [,, dir, rid, ...ts] = process.argv;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.goto('file://' + dir + '/index.html', {waitUntil:'domcontentloaded'}); await p.waitForFunction(() => window.__timelines); await p.waitForTimeout(500);
  for (const t of ts) { await p.evaluate(([rid, t]) => { window.__timelines[rid].seek(+t, false); }, [rid, t]); await p.waitForTimeout(80);
    await p.screenshot({ path: dir + '/still-' + t + '.png' }); }
  await b.close(); })();"""
    (HERE / "still.js").write_text(js)
    subprocess.run(["node", str(HERE / "still.js"), str(proj), rid, *map(str, ts)], check=True,
                   env={**os.environ, "NODE_PATH": subprocess.run(["npm", "root", "-g"], capture_output=True, text=True).stdout.strip()})


if __name__ == "__main__":
    rid = sys.argv[1]
    layouts = [x for x in sys.argv[2:] if x in LAYOUTS] or list(LAYOUTS)
    for lay in layouts:
        proj, total = build(rid, lay)
        print(f"built {proj} ({total}s)")
        if "--build-only" in sys.argv:
            continue
        out = HERE / "out" / f"{rid}-{lay}.mp4"
        out.parent.mkdir(exist_ok=True)
        # Instagram-grade: CRF 14 capped at 20 Mbps, a keyframe every second, 30 fps
        subprocess.run(["npx", "--prefix", "/tmp/hfx", "hyperframes", "render", str(proj), "-o", str(out), "--crf", "14",
                        "--max-bitrate", "20M", "--keyframe-interval", "1", "--fps", "30", "-w", os.environ.get("HF_WORKERS", "4")],
                       check=True, cwd="/tmp/hfx", env={**os.environ, "PUPPETEER_EXECUTABLE_PATH": "/opt/pw-browsers/chromium",
                                                       "HYPERFRAMES_NO_TELEMETRY": "1"})
        print("rendered", out)
