# Rive sources

Each folder is a Rive CLI project (RML text). The built files live in `public/`.

| Project | Output | Artboard(s) | State machine | Inputs |
|---|---|---|---|---|
| orbit | public/mascot/orbit.riv | Orbit (512x512) | OrbitStateMachine | number `pose`: 0 idle, 1 wave, 2 point, 3 think, 4 cheer, 5 sleep |
| loader | public/rive/loader.riv | Loader (160x160) | Loader | none, loops |
| success | public/rive/success.riv | Success (160x160) | Success | trigger `fire` (fire again to replay) |
| empty | public/rive/empty.riv | EmptyDocuments, EmptyPeople, EmptyLedger, EmptySearch (240x180) | Idle | none, loops |
| theme-toggle | public/rive/theme-toggle.riv | ThemeToggle (56x32) | Toggle | boolean `dark` |
| hero | public/rive/hero.riv | Hero (1200x720), nests Orbit | Hero | none, loops (6 s) |

`hero/orbit.rml` is a copy of `orbit/scene.rml` marked as a component; copy it again after changing Orbit.

## Rebuilding

```bash
curl -fsSL https://releases.rive.app/cli/install.sh | sh   # once
rive login                                                  # once, needed for --publish
cd design/rive/orbit && rive . --publish                    # writes build/orbit.riv
cp build/orbit.riv ../../../public/mascot/orbit.riv
```

`rive .` opens a live preview; `rive . --verify` checks a project without exporting.
A workspace on Rive's Free plan exports files with a short Rive splash screen; Cadet or higher removes it.
