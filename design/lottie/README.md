# Lottie animations

Free, splash-free versions of the Rive scenes in `design/rive/`, played by `lottie-web` (light SVG
build, no eval). The app plays these by default; Rive (which shows a free-plan splash) only when `RIVE_ENABLED=1`.

```bash
python3 design/lottie/build.py   # writes public/lottie/*.json
```

| File | Size | Used by | How it plays |
|---|---|---|---|
| orbit.json | 512x512 | `OrbitMascot` | markers `idle`, `wave`, `point`, `think`, `cheer`, `sleep`; the app loops one segment |
| loader.json | 160x160 | `PageLoader` | loops |
| success.json | 160x160 | `SuccessMark` (toasts) | plays once, holds the last frame |
| theme-toggle.json | 32x32 | `ThemeToggleArt` | frame 0 moon (light mode), frame 15 sun (dark mode); played forward or back |
| empty-*.json | 240x180 | `EmptyState` | loops |
| hero.json | 1200x720 | marketing hero | 6 s loop, Orbit waving as a precomp |

`lottie_kit.py` holds the small JSON helpers, `orbit.py` the mascot and its poses, `build.py` everything else.
People who prefer reduced motion get a still frame of each animation.
