"""Build the Dhaagu Rive project (scene.rml) from the SVG model in design/mascot/dhaagu.py.

    python3 design/rive/dhaagu/build.py          # writes scene.rml
    cd design/rive/dhaagu && rive . --verify     # check
    cd design/rive/dhaagu && rive . --publish    # needs `rive login`; writes build/dhaagu.riv
    cp build/dhaagu.riv ../../../public/mascot/dhaagu.riv

Contract (same shape as Orbit, so the web component stays simple):
  artboard "Dhaagu" 512x512, state machine "DhaaguStateMachine",
  number input "pose": 0 idle, 1 wave, 2 point, 3 think, 4 cheer, 5 sleep.
"""
from __future__ import annotations

import copy
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "mascot"))
import dhaagu as d  # noqa: E402

POSES = [
    ("idle", d.Look("idle", eyes="open", brows="soft", mouth="smile", arms="rest")),
    ("wave", d.Look("wave", eyes="open", brows="up", mouth="grin", arms="wave")),
    ("point", d.Look("point", eyes="open", gaze=(0.8, -0.2), brows="raised", mouth="smile", arms="point")),
    ("think", d.Look("think", eyes="open", gaze=(-0.6, -0.8), brows="raised", mouth="flat", arms="think")),
    ("cheer", d.Look("cheer", eyes="happy", brows="up", mouth="grin", arms="cheer", extras=["confetti"])),
    ("sleep", d.Look("sleep", eyes="closed", brows="soft", mouth="small", arms="rest", tilt=-6)),
]


def rive_svg() -> str:
    groups = []
    for i, (name, look) in enumerate(POSES):
        d.PIVOT_PREFIX = f"{name}_"
        groups.append(f'<g id="pose_{name}" opacity="{1 if i == 0 else 0}">{d.body(look)}</g>')
    d.PIVOT_PREFIX = ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">{d.DEFS}'
        '<ellipse cx="256" cy="458" rx="118" ry="13" fill="#0d151d" opacity=".13"/>'
        f'<g id="bob" transform="translate(256 448)"><g transform="translate(-256 -448)">{"".join(groups)}</g></g></svg>'
    )


def kf(frames_values, interp="cubic"):
    out = []
    for f, v in frames_values:
        if interp == "cubic":
            out.append(f'<KeyFrameDouble frame="{f}" value="{v}" interpolationType="cubic"><CubicEaseInterpolator/></KeyFrameDouble>')
        else:
            out.append(f'<KeyFrameDouble frame="{f}" value="{v}" interpolationType="{interp}"/>')
    return "".join(out)


def keyed(obj_id, **props):
    inner = "".join(f'<KeyedProperty property="{p}">{v}</KeyedProperty>' for p, v in props.items())
    return f'<KeyedObject objectId="{obj_id}">{inner}</KeyedObject>'


def main() -> None:
    svg_path = HERE / "build" / "dhaagu.svg"
    svg_path.parent.mkdir(exist_ok=True)
    svg_path.write_text(rive_svg())
    tmp = HERE / "build" / "converted.rml"
    subprocess.run(["rive", "svg", str(svg_path), f"--out={tmp}", "--artboard=Dhaagu", "--force", "--quiet"], check=True)
    rml = tmp.read_text()

    # give every named node we animate a stable id
    ids: dict[str, str] = {}
    counter = [9000]

    def add_id(m: re.Match) -> str:
        name = m.group(2)
        if name in ids:
            raise SystemExit(f"duplicate node name {name}")
        counter[0] += 1
        ids[name] = f"0:{counter[0]}"
        return f'{m.group(1)}name="{name}" id="{ids[name]}"'

    wanted = ["bob"] + [f"pose_{n}" for n, _ in POSES] + [f"{n}_{p}" for n, _ in POSES for p in ("armL", "armR", "eyeL", "eyeR", "knot")]
    for name in wanted:
        rml, n = re.subn(rf'(<Node [^>]*?)name="({re.escape(name)})"', add_id, rml, count=1)
        if not n:
            raise SystemExit(f"node {name} missing after conversion")

    anims, states = [], []
    for i, (name, _) in enumerate(POSES):
        parts = []
        for j, (other, _) in enumerate(POSES):
            parts.append(keyed(ids[f"pose_{other}"], opacity=f'<KeyFrameDouble frame="0" value="{1 if i == j else 0}"/>'))
        dur = 120
        if name == "cheer":
            parts.append(keyed(ids["bob"], y=kf([(0, 448), (24, 400), (48, 448), (60, 448)]),
                               scaleY=kf([(0, 0.95), (12, 1.04), (46, 0.94), (60, 0.95)])))
            dur = 60
            parts.append(keyed(ids[f"{name}_armL"], rotation=kf([(0, 0), (30, -0.25), (60, 0)])))
            parts.append(keyed(ids[f"{name}_armR"], rotation=kf([(0, 0), (30, 0.25), (60, 0)])))
        elif name == "sleep":
            dur = 180
            parts.append(keyed(ids["bob"], y=kf([(0, 448)]), scaleY=kf([(0, 1), (90, 1.03), (180, 1)]), scaleX=kf([(0, 1), (90, 0.985), (180, 1)])))
        else:
            parts.append(keyed(ids["bob"], y=kf([(0, 448), (60, 438), (120, 448)]), scaleY=kf([(0, 1)]), scaleX=kf([(0, 1)])))
        if name == "wave":
            parts.append(keyed(ids[f"{name}_armR"], rotation=kf([(0, 0), (12, -0.3), (24, 0.22), (36, -0.3), (48, 0.22), (66, 0), (120, 0)])))
        if name == "point":
            parts.append(keyed(ids[f"{name}_armR"], rotation=kf([(0, 0), (30, -0.14), (60, 0), (90, -0.14), (120, 0)])))
        if name == "think":
            parts.append(keyed(ids[f"{name}_knot"], rotation=kf([(0, -0.12), (60, 0.12), (120, -0.12)])))
        else:
            parts.append(keyed(ids[f"{name}_knot"], rotation=kf([(0, -0.07), (60 if dur >= 120 else 30, 0.07), (dur, -0.07)])))
        if name not in ("sleep", "cheer"):
            blink = kf([(0, 1), (int(dur * 0.8), 1), (int(dur * 0.8) + 4, 0.1), (int(dur * 0.8) + 9, 1), (dur, 1)], "linear")
            parts.append(keyed(ids[f"{name}_eyeL"], scaleY=blink))
            parts.append(keyed(ids[f"{name}_eyeR"], scaleY=blink))
        anims.append(f'<LinearAnimation loopValue="loop" fps="60" duration="{dur}" name="{name}" id="0:{8100 + i}">{"".join(parts)}</LinearAnimation>')

    for i, (name, _) in enumerate(POSES):
        trans = "".join(
            f'<StateTransition stateToId="0:{8200 + j}" duration="250" enableEarlyExit="true"><TransitionNumberCondition inputId="0:8001" opValue="equal" value="{j}"/></StateTransition>'
            for j in range(len(POSES)) if j != i
        )
        states.append(f'<AnimationState x="{160 + 180 * i}" y="0" animationId="0:{8100 + i}" id="0:{8200 + i}">{trans}</AnimationState>')

    sm = (
        '<StateMachine name="DhaaguStateMachine" id="0:8000"><StateMachineNumber name="pose" id="0:8001"/>'
        '<StateMachineLayer name="Pose" id="0:8002"><AnyState x="0" y="-160"/><ExitState x="900" y="-160"/>'
        '<EntryState x="0" y="0"><StateTransition stateToId="0:8200"/></EntryState>'
        f'{"".join(states)}</StateMachineLayer></StateMachine>'
    )
    rml = rml.replace('<Artboard width="512" height="512" name="Dhaagu" id="0:1">',
                      '<Artboard defaultStateMachineId="0:8000" width="512" height="512" name="Dhaagu" id="0:1">', 1)
    rml = rml.replace("</Artboard>", "".join(anims) + sm + "</Artboard>", 1)
    (HERE / "scene.rml").write_text(rml)
    if not (HERE / "rive.yaml").exists():
        (HERE / "rive.yaml").write_text("name: dhaagu\nlogs:\n  file: build/rive.log\n  problems: build/problems.log\n")
    print("wrote", HERE / "scene.rml", f"({len(rml) // 1024} KB)")


if __name__ == "__main__":
    if not shutil.which("rive"):
        raise SystemExit("install the Rive CLI first: curl -fsSL https://releases.rive.app/cli/install.sh | sh")
    main()
