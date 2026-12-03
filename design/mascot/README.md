# Dhaagu, the Stakethread mascot

A little spool of ink thread (*dhaaga*) with a marigold (genda phool) topknot. The loose thread
end makes the arms, each finishing in a marigold knot, which ties Dhaagu to the "S thread" logo.

| File | What |
|---|---|
| `dhaagu.py` | Source of truth. Every expression is a `Look` (eyes, brows, mouth, arms, extras). |
| `public/mascot/dhaagu/<look>.svg` | Sticker versions (cream rim, reads on light and dark). |
| `public/mascot/dhaagu/<look>-animated.svg` | Self-playing SVGs for the web (CSS keyframes, stop for reduced motion). |
| `design/rive/dhaagu/` | Rive project generated from the same art (`build.py`), 6 poses on one state machine. |

```bash
python3 design/mascot/dhaagu.py --public       # regenerate the SVGs
python3 design/rive/dhaagu/build.py            # regenerate scene.rml
cd design/rive/dhaagu && rive . --publish && cp build/dhaagu.riv ../../../public/mascot/dhaagu.riv   # needs rive login
```

The app shows Dhaagu through `OrbitMascot` (`src/components/brand/OrbitMascot.tsx`, also exported
as `DhaaguMascot`). It plays the Rive file when `public/mascot/dhaagu.riv` exists, otherwise the
animated SVG. The public site forces the SVG engine via `MascotSlot`, so no Rive splash shows there.

## Keep on model
- Ink winding `#1b2733`, sandalwood flanges `#f1ddb4`, marigold `#f2a516`, coral blush `#ff7a59`, cream face lines `#fff6e6`.
- Big white eyes high on the winding; brows and mouth are cream lines, never black.
- Red only appears for money being lost (the rupee extras), as in the product.
- Dhaagu never holds a weapon, never mocks a real person or firm, and never gives legal or tax advice.
