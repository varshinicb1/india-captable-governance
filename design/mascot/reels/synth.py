"""Royalty-free sound bed and sfx, synthesised locally (no samples)."""
import numpy as np, wave, sys
SR = 44100
def write(path, x):
    x = np.clip(x, -1, 1); w = wave.open(path, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    st = np.stack([x, x], 1) if x.ndim == 1 else x
    w.writeframes((st * 32767).astype('<i2').tobytes()); w.close()
def note(f, dur, amp=.3, decay=6.0, harm=(1, .5, .25)):
    t = np.arange(int(dur * SR)) / SR
    env = np.exp(-decay * t) * np.minimum(1, t * 400)
    return amp * env * sum(a * np.sin(2 * np.pi * f * (i + 1) * t) for i, a in enumerate(harm)) / sum(harm)
def kick(dur=.35):
    t = np.arange(int(dur * SR)) / SR; f = 50 + 90 * np.exp(-28 * t)
    return .9 * np.exp(-9 * t) * np.sin(2 * np.pi * np.cumsum(f) / SR)
def hat(dur=.06):
    n = int(dur * SR); return .12 * np.random.default_rng(1).uniform(-1, 1, n) * np.exp(-60 * np.arange(n) / SR)
def bed(seconds, bpm=104):
    beat = 60 / bpm; n = int(seconds * SR) + SR; out = np.zeros(n)
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    prog = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]  # Am F C G
    pent = [69, 72, 74, 76, 79, 81]
    rng = np.random.default_rng(7); i = 0; t = 0.0
    while t < seconds:
        bar = int(t / (4 * beat)) % 4; s = int(t * SR)
        def add(x, at=s):
            e = min(n, at + len(x)); out[at:e] += x[:e - at]
        pos = i % 8
        if pos in (0, 4): add(kick() * .5)
        if pos in (2, 6): add(hat())
        if pos % 2 == 1: add(hat() * .6)
        if pos == 0:
            for m in prog[bar]: add(note(hz(m - 12), 4 * beat, .07, 1.2, (1, .3)))
        if rng.random() < .55: add(note(hz(pent[rng.integers(len(pent))]), beat, .09, 7, (1, .6, .3, .1)))
        i += 1; t += beat / 2
    out = out[:int(seconds * SR)]
    fade = int(1.2 * SR); out[-fade:] *= np.linspace(1, 0, fade)
    return out / max(1e-9, np.abs(out).max()) * .5
def pop():
    t = np.arange(int(.14 * SR)) / SR; f = 900 * np.exp(-14 * t) + 300
    return .7 * np.exp(-22 * t) * np.sin(2 * np.pi * np.cumsum(f) / SR)
def whoosh():
    n = int(.45 * SR); x = np.random.default_rng(3).normal(0, 1, n); t = np.arange(n) / SR
    env = np.sin(np.pi * t / t[-1]) ** 2; y = np.zeros(n); a = 0
    for k in range(n):  # one-pole low-pass with sweeping cutoff
        c = .02 + .25 * (k / n); a += c * (x[k] - a); y[k] = a
    return .6 * env * y / np.abs(y).max()
def ding():
    return note(1318.5, .9, .5, 5, (1, .4, .2)) + np.pad(note(1760, .7, .4, 5, (1, .4)), (int(.09 * SR), int(.9 * SR)))[:int(.9 * SR)]
if __name__ == '__main__':
    write('bed.wav', bed(float(sys.argv[1]) if len(sys.argv) > 1 else 40))
    write('pop.wav', pop()); write('whoosh.wav', whoosh()); write('ding.wav', ding())
