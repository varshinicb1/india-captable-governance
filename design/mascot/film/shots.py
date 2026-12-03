"""Shot list for the Dhaagu film (shared by film.py inside Blender and cut.py outside it)."""
import math

FPS = 24

# ------------------------------------------------------------------ shots
# vo: (cache wav name, start seconds). look schedule: [(frame, variant)]. Talk variants are added automatically.
SHOTS = {
    "s1": dict(frames=60, looks=[(1, "sleepy")], vo=None,
               cam=[(1, (0.9, -11.5, 3.3), (0, 0, 1.9), 42), (60, (0.5, -9.6, 2.9), (0, 0, 1.9), 46)],
               phone_on=28),
    "s2": dict(frames=72, looks=[(1, "sleepy"), (8, "panic")], vo=("vo3-762214d91c2bd95d.wav", 0.55),
               cam=[(1, (0, -10.2, 2.8), (0, 0, 1.9), 44), (14, (0, -8.2, 2.5), (0, 0, 2.0), 46), (72, (0.2, -7.9, 2.5), (0, 0, 2.0), 46)],
               jump=(8, 0.9), shake=(10, 34), phone_on=1),
    "s3": dict(frames=115, looks=[(1, "facepalm")], vo=("vo3-b670cdc4fd18a10d.wav", 0.4),
               cam=[(1, ("orbit", -18, 10.8, 3.2), (0, 0, 1.8), 40), (115, ("orbit", 12, 10.0, 2.8), (0, 0, 1.8), 40)],
               papers="fall"),
    "s4": dict(frames=62, looks=[(1, "think"), (26, "point")], vo=("vo3-2e849f92f1c4a5a0.wav", 0.45),
               cam=[(1, (-0.4, -8.6, 2.7), (0, 0, 2.0), 46), (62, (-0.2, -7.9, 2.6), (0, 0, 2.0), 48)],
               papers="scattered", perk=26),
    "s5": dict(frames=110, looks=[(1, "hello")], vo=("vo3-2e36e0485e6d1fc0.wav", 0.55),
               cam=[(1, ("orbit", -28, 10.4, 3.6), (0.2, 0.4, 2.2), 34), (110, ("orbit", 16, 9.4, 2.9), (0.2, 0.4, 2.1), 36)],
               papers="thread"),
    "s6": dict(frames=72, looks=[(1, "celebrate")], vo=("vo3-88514e9b2c37aafa.wav", 0.5),
               cam=[(1, (0, -9.0, 1.1), (0, 0, 2.3), 38), (72, (0, -8.3, 1.0), (0, 0, 2.3), 40)],
               jump=(4, 1.1), jump2=(36, 0.7), confetti=True, papers="stack"),
    "s7": dict(frames=84, looks=[(1, "hello")], vo=("vo3-16ceb8d8bee51fd1.wav", 0.45),
               cam=[(1, (0, -10.4, 2.7), (0, 0, 2.0), 44), (84, (0, -9.8, 2.6), (0, 0, 2.0), 44)],
               wave=True, papers="stack"),
}

# where the sheets hang while the thread passes through them: an arc behind and beside Dhaagu
ARC = [(2.9 * math.cos(a), 0.6 + 2.2 * math.sin(a), 1.3 + 2.4 * max(0.0, math.sin(a)) ** 0.5)
       for a in (math.radians(d) for d in (-12, 8, 28, 48, 68, 112, 132, 152, 172, 192))]
ARC.sort(key=lambda p: -p[0])

TALK_MOUTH = {"grin": "o", "smile": "o", "smirk": "o", "flat": "o", "wobble": "o", "small": "o", "tongue": "o", "o": "grin"}


