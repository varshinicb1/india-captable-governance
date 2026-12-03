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

FPS = 30
W, H = 1080, 1920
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
                    "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,apad=pad_dur=0.05",
                    str(out)], check=True)
    raw.unlink()


def tts(text: str, speaker: str, lang: str, pace: float) -> Path:
    """Sarvam TTS with a sanity check: the clip must be a plausible length and the
    transcript must share most words with the script, otherwise it is regenerated."""
    spoken = text.replace("Stakethread", "Stake thread")
    h = hashlib.sha1(f"{spoken}|{speaker}|{lang}|{pace}|v2".encode()).hexdigest()[:16]
    out = CACHE / f"vo-{h}.wav"
    if out.exists():
        return out
    want = set(re.findall(r"[a-z]+", spoken.lower()))
    best = None
    for attempt, temp in enumerate((0.5, 0.3, 0.7, 0.2)):
        _tts_once(spoken, speaker, lang, pace, temp, out)
        dur, _ = wav_info(out)
        max_dur = len(spoken) / 9 + 1.5
        got = set(re.findall(r"[a-z]+", " ".join(w["text"] for w in stt_words(out, lang, cache=False)).lower()))
        overlap = len(want & got) / max(1, len(want))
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
def build(rid: str) -> tuple[Path, float]:
    spec = REELS[rid]
    proj = HERE / "build" / rid
    if proj.exists():
        shutil.rmtree(proj)
    (proj / "a").mkdir(parents=True)
    for f in ("bed.wav", "pop.wav", "whoosh.wav", "ding.wav"):
        shutil.copy(HERE / "audio" / f, proj / "a" / f)
    voice = spec["voice"]
    els, js, audio = [], [], []
    m_imgs = {}
    t = 0.0
    flips = []  # (time, img_id) mascot frame to show
    layout_moves = []
    for bi, beat in enumerate(spec["beats"]):
        say = beat.get("say", "")
        pre = beat.get("pre", 0.25)
        if say:
            wav = tts(say, beat.get("speaker", voice["speaker"]), voice["lang"], beat.get("pace", voice["pace"]))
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
            els.append(f'<div class="hook{' dk' if beat.get('bg') == 'dark' else ''}" id="{hid}"{' style="visibility:visible"' if bi == 0 else ''}>{hl(beat["hook"])}</div>')
            js.append(f'tl.fromTo("#{hid}", {{autoAlpha:{1 if bi == 0 else 0}, y:{0 if bi == 0 else -60}, scale:{.86 if bi == 0 else .9}}}, {{autoAlpha:1, y:0, scale:1, duration:.45, ease:"back.out(2.2)"}}, {start:.3f});')
            js.append(f'tl.to("#{hid}", {{autoAlpha:0, y:-30, duration:.25}}, {end - 0.22:.3f});')
        # card
        card = beat.get("card")
        if card:
            cid = f"card{bi}"
            kind = card["kind"]
            if kind == "phone":
                shutil.copy(card["img"], proj / "a" / f"shot{bi}.png")
                els.append(f'<div class="card phone" id="{cid}"><img src="a/shot{bi}.png"></div>')
            elif kind == "notif":
                els.append(
                    f'<div class="card notif" id="{cid}"><div class="ni"><div class="nicon">💬</div><div class="napp">{html.escape(card["app"])}</div><div class="ntime">now</div></div>'
                    f'<div class="ntitle">{html.escape(card["title"])}</div><div class="nbody">{hl(card["body"])}</div></div>'
                )
            elif kind == "stamp":
                els.append(f'<div class="card stamp" id="{cid}"><div class="big">{hl(card["big"])}</div><div class="small">{hl(card.get("small", ""))}</div></div>')
            elif kind == "files":
                rows = "".join(f'<div class="frow"><span class="xl">X</span>{html.escape(f)}</div>' for f in card["files"])
                els.append(f'<div class="card files" id="{cid}">{rows}</div>')
            elif kind == "list":
                rows = "".join(f'<div class="lrow"><span class="dot {c}"></span><span>{hl(x)}</span></div>' for x, c in card["items"])
                els.append(f'<div class="card list" id="{cid}"><div class="ltitle">{hl(card.get("title", ""))}</div>{rows}</div>')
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
                spans = "".join(f'<span class="w{" on" if h else ""}">{html.escape(w)}</span> ' for w, h in ch)
                els.append(f'<div class="cap" id="{capid}">{spans}</div>')
                js.append(f'tl.fromTo("#{capid}", {{autoAlpha:0, scale:.7}}, {{autoAlpha:1, scale:1, duration:.16, ease:"back.out(3)"}}, {cs:.3f});')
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
        js.append(f'tl.fromTo("#endcard", {{autoAlpha:0, y:80}}, {{autoAlpha:1, y:0, duration:.5, ease:"back.out(1.8)"}}, {start:.3f});')
        js.append(f'tl.from("#endcard .cta", {{scale:.6, autoAlpha:0, duration:.4, ease:"back.out(3)"}}, {start + 0.5:.3f});')
        layout_moves.append((start, "end"))
        if endc.get("look"):
            look = endc["look"]
            if look not in m_imgs:
                m_imgs[look] = mascot_variants(look, proj / "a")
            flips.append((start, f"{look}-base"))
        if endc.get("say"):
            wav = tts(endc["say"], voice["speaker"], voice["lang"], voice["pace"])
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
    POS = {
        "center": dict(x=540, y=1000, s=1.3),
        "corner": dict(x=230, y=1250, s=0.72),
        "low": dict(x=540, y=1080, s=1.15),
        "right": dict(x=820, y=1300, s=0.5),
        "end": dict(x=540, y=1180, s=0.85),
    }
    for tt, pos in layout_moves:
        p = POS[pos]
        js.append(f'tl.to("#m", {{x:{p["x"] - 360}, y:{p["y"] - 360}, scale:{p["s"]}, duration:.5, ease:"back.out(1.4)"}}, {tt:.3f});')
    # idle bob across the whole reel
    js.append(f'tl.fromTo("#mb", {{y:0}}, {{y:-18, duration:.45, ease:"sine.inOut", yoyo:true, repeat:{int(total / 0.45)}}}, 0);')
    js.append('tl.set("#m", {autoAlpha:1}, 0);')
    if spec["beats"][0].get("bg") == "dark":
        js.insert(0, 'tl.set("#bg-dark", {autoAlpha:1}, 0);')

    first = POS[layout_moves[0][1]] if layout_moves else POS["center"]
    page = TEMPLATE.format(
        rid=rid, total=total, W=W, H=H,
        els="\n".join(els), imgs="\n".join(imgs), audio="\n".join(audio), js="\n".join(js),
        mx=first["x"] - 360, my=first["y"] - 360, ms=first["s"],
        darkinit="opacity:1;visibility:visible" if spec["beats"][0].get("bg") == "dark" else "",
        watermark=html.escape(spec.get("handle", "@stakethread")),
    )
    (proj / "index.html").write_text(page)
    return proj, total


CSS = """
*{box-sizing:border-box} html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:#ece9e2}
#stage{position:relative;width:1080px;height:1920px;overflow:hidden;font-family:'Inter Display','Inter',sans-serif;color:#1b2733}
.bg{position:absolute;inset:0}
#bg-light{background:radial-gradient(900px 700px at 80% 12%,#ffe2a3 0%,rgba(255,226,163,0) 60%),radial-gradient(800px 800px at 10% 90%,#f6d2c1 0%,rgba(246,210,193,0) 60%),#ece9e2}
#bg-light:after,#bg-dark:after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(180deg,transparent 0 118px,rgba(27,39,51,.07) 118px 120px)}
#bg-dark{background:radial-gradient(900px 700px at 80% 10%,rgba(242,165,22,.32) 0%,rgba(242,165,22,0) 60%),radial-gradient(800px 800px at 10% 95%,rgba(229,72,77,.25),rgba(229,72,77,0) 60%),#10161c;opacity:0;visibility:hidden}
#bg-dark:after{background:repeating-linear-gradient(180deg,transparent 0 118px,rgba(255,255,255,.05) 118px 120px)}
.hook{position:absolute;left:70px;right:70px;top:230px;font-weight:900;font-size:92px;line-height:1.02;letter-spacing:-2.5px;text-align:center;visibility:hidden;color:#1b2733;text-shadow:0 2px 0 rgba(255,255,255,.4)}
.hook.dk{color:#fff;text-shadow:none}
.hl{background:#f2a516;color:#1b2733;padding:0 14px;border-radius:18px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
#m{position:absolute;left:0;top:0;width:720px;height:720px;transform-origin:50% 50%}
#mb,#mi{position:absolute;inset:0;transform-origin:50% 88%}
.mf{position:absolute;inset:0;width:720px;height:720px;visibility:hidden;opacity:0}
.cap{position:absolute;left:60px;right:60px;top:1500px;text-align:center;font-weight:900;font-size:76px;line-height:1.05;letter-spacing:-1.5px;color:#fff;visibility:hidden;
  -webkit-text-stroke:14px #10161c;paint-order:stroke fill;text-shadow:0 8px 0 #10161c}
.cap .on{color:#f2a516} .cap .w{display:inline-block;margin:0 9px}
.card{position:absolute;visibility:hidden}
.phone{left:400px;top:470px;width:600px;height:1010px;border-radius:64px;overflow:hidden;border:14px solid #10161c;background:#fff;box-shadow:0 40px 90px rgba(13,21,29,.35)}
.phone img{width:100%;display:block}
.notif{left:70px;right:70px;top:560px;padding:34px 40px;border-radius:44px;background:rgba(255,255,255,.88);backdrop-filter:blur(30px);box-shadow:0 30px 80px rgba(0,0,0,.35);color:#10161c}
.ni{display:flex;align-items:center;gap:16px;font-size:30px;color:#5b6570}.nicon{width:54px;height:54px;border-radius:14px;background:#25d366;display:grid;place-items:center;font-size:30px}.napp{font-weight:700;flex:1}
.ntitle{font-weight:800;font-size:42px;margin-top:18px}.nbody{font-size:44px;line-height:1.2;margin-top:8px;font-weight:500}
.stamp{left:90px;right:90px;top:560px;text-align:center;padding:40px;border-radius:48px;background:#fff;border:8px solid #e5484d;transform-origin:50% 50%;box-shadow:0 30px 70px rgba(229,72,77,.3)}
.stamp .big{font-size:150px;font-weight:900;color:#e5484d;letter-spacing:-4px;line-height:1}.stamp .small{font-size:44px;font-weight:700;margin-top:14px;color:#1b2733}
.files{left:110px;right:110px;top:540px;padding:26px;border-radius:40px;background:#fff;box-shadow:0 30px 70px rgba(0,0,0,.25)}
.frow{display:flex;align-items:center;gap:20px;font-size:40px;font-weight:600;padding:16px 10px;border-bottom:2px solid #eee;font-family:'Inter',monospace;color:#1b2733}
.frow:last-child{border:none;color:#e5484d}.xl{width:56px;height:56px;border-radius:12px;background:#1d6f42;color:#fff;font-weight:900;display:grid;place-items:center;font-size:32px;flex:none}
.list{left:80px;right:80px;top:520px;padding:40px 44px;border-radius:48px;background:rgba(255,255,255,.92);box-shadow:0 30px 70px rgba(0,0,0,.25)}
.ltitle{font-size:40px;font-weight:800;margin-bottom:16px;color:#5b6570}.lrow{display:flex;gap:22px;align-items:center;font-size:50px;font-weight:700;padding:14px 0}
.dot{width:30px;height:30px;border-radius:50%;flex:none}.dot.r{background:#e5484d}.dot.a{background:#f2a516}.dot.g{background:#2f9e6b}
#endcard{position:absolute;left:0;right:0;top:300px;text-align:center;visibility:hidden}
#endcard .logo svg{width:220px;height:220px}
#endcard .word{font-size:118px;font-weight:900;letter-spacing:-4px;margin-top:10px}
#endcard .tag{font-size:50px;font-weight:600;color:#3b4652;margin:10px 90px 0;line-height:1.15}
#endcard .cta{display:inline-block;margin-top:40px;padding:28px 54px;border-radius:999px;background:#1b2733;color:#fff;font-size:46px;font-weight:800}
#endcard .cta .hl{color:#1b2733}
#wm{position:absolute;right:46px;top:120px;font:700 30px Inter;color:rgba(27,39,51,.45)}
#endcard .url{margin-top:26px;font-size:40px;font-weight:700;color:#3b4652;letter-spacing:-.5px}
#mi img{filter:drop-shadow(0 26px 30px rgba(13,21,29,.18))}
"""

TEMPLATE = (
    """<!doctype html><html><head><meta charset="utf-8"><style>"""
    + CSS.replace("{", "{{").replace("}", "}}")
    + """</style></head><body>
<div id="stage" data-composition-id="{rid}" data-start="0" data-duration="{total}" data-width="{W}" data-height="{H}">
<div class="bg" id="bg-light"></div><div class="bg" id="bg-dark" style="{darkinit}"></div>
<div id="m" style="transform:translate({mx}px,{my}px) scale({ms})"><div id="mb"><div id="mi">{imgs}</div></div></div>
{els}
<div id="wm">{watermark}</div>
{audio}
</div>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js"></script>
<script>
const tl = gsap.timeline({{paused:true}});
{js}
tl.set({{}}, {{}}, {total});
window.__timelines = window.__timelines || {{}}; window.__timelines["{rid}"] = tl;
</script></body></html>"""
)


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
    proj, total = build(rid)
    print(f"built {proj} ({total}s)")
    if "--still" in sys.argv:
        still(proj, rid, [float(x) for x in sys.argv[sys.argv.index("--still") + 1:]])
    else:
        out = HERE / "out" / f"{rid}.mp4"
        out.parent.mkdir(exist_ok=True)
        # Instagram-grade: CRF 14 capped at 20 Mbps, a keyframe every second, 30 fps
        subprocess.run(["npx", "--prefix", "/tmp/hfx", "hyperframes", "render", str(proj), "-o", str(out), "--crf", "14",
                        "--max-bitrate", "20M", "--keyframe-interval", "1", "--fps", "30", "-w", os.environ.get("HF_WORKERS", "4")],
                       check=True, cwd="/tmp/hfx", env={**os.environ, "PUPPETEER_EXECUTABLE_PATH": "/opt/pw-browsers/chromium"})
        print("rendered", out)
