"""Dhaagu: the 3D short ("Ek thread mein"). Seven shots on a Diwali-lit desk, rendered in Blender Cycles.

Each shot is a tiny animated scene: the 3D Dhaagu from design/mascot/3d/dhaagu3d.py, a set (teak desk,
red bahi-khata, kulhad chai, a phone, string-light bokeh), a moving camera with depth of field, and
expression changes that pop on a squash. Mouth flaps follow the Sarvam voiceover envelope.

    blender -b -P design/mascot/film/film.py -- --shot s2 --out out/s2/ --size 1080 --samples 24 [--range 1-36]

Shots are square (1080 x 1080) so one render serves 9:16 (Reels, Shorts) and 16:9 (YouTube) edits;
cut.py lays them out with HyperFrames. Props textures: python3 design/mascot/film/make_props.py first.
"""
from __future__ import annotations

import argparse
import copy
import json
import math
import random
import sys
import wave
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "3d"))
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))
import dhaagu3d as D  # noqa: E402
from dhaagu import LOOKS  # noqa: E402

PROPS = HERE / "props"
VO = HERE / "vo"
from shots import ARC, FPS, SHOTS, TALK_MOUTH  # noqa: E402


def look(name):
    return copy.deepcopy(next(l for l in LOOKS if l.name == name))


def key(obj, path, idx, pairs, interp="BEZIER"):
    for f, v in pairs:
        if idx is None:
            setattr(obj, path, v)
            obj.keyframe_insert(path, frame=f)
        else:
            getattr(obj, path)[idx] = v
            obj.keyframe_insert(path, index=idx, frame=f)
    if obj.animation_data and obj.animation_data.action:
        for fc in obj.animation_data.action.fcurves:
            if fc.data_path == path and (idx is None or fc.array_index == idx):
                for kp in fc.keyframe_points:
                    kp.interpolation = interp


def envelope(wav_name, start, frames):
    """Per-frame mouth-open booleans from the voiceover loudness."""
    talk = [False] * (frames + 2)
    if not wav_name:
        return talk
    with wave.open(str(VO / wav_name)) as w:
        n, sr, ch = w.getnframes(), w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(n), dtype="<i2").astype(np.float32) / 32768
    if ch > 1:
        x = x.reshape(-1, ch).mean(1)
    hop = sr // FPS
    env = np.array([np.sqrt(np.mean(x[i : i + hop] ** 2)) for i in range(0, len(x) - hop, hop)])
    env = env / max(env.max(), 1e-6)
    off = int(round(start * FPS))
    for k, e in enumerate(env):
        f = off + k + 1
        if 1 <= f <= frames and e > 0.22 and (k // 2) % 2 == 0:
            talk[f] = True
    return talk


# ------------------------------------------------------------------ set
def mat_img(name, path, emit=0.0, rough=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(path))
    nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    if emit:
        nt.links.new(tex.outputs["Color"], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = emit
    return m


def plane(name, w, h, mat):
    bpy.ops.mesh.primitive_plane_add(size=1)
    o = bpy.context.active_object
    o.name = name
    o.scale = (w, h, 1)
    o.data.materials.append(mat)
    return o


def rounded_box(name, size, mat, bevel=0.05, loc=(0, 0, 0), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    o.data.materials.append(mat)
    bv = o.modifiers.new("b", "BEVEL")
    bv.width, bv.segments = bevel, 4
    bv.affect = "EDGES"
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for p in o.data.polygons:
        p.use_smooth = True
    o.modifiers.new("w", "WEIGHTED_NORMAL")
    return o


def build_set(M):
    teak = D.principled("Teak", D.lin("#7a4a2a"), rough=0.55, coat=0.25, coat_r=0.35)
    nt = teak.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    w = nt.nodes.new("ShaderNodeTexWave")
    w.wave_type, w.bands_direction = "BANDS", "X"
    w.inputs["Scale"].default_value = 0.9
    w.inputs["Distortion"].default_value = 9
    w.inputs["Detail"].default_value = 6
    nt.links.new(tc.outputs["Object"], w.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = D.lin("#5a3119")
    ramp.color_ramp.elements[1].color = D.lin("#9a6438")
    nt.links.new(w.outputs["Fac"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], b.inputs["Base Color"])
    desk = plane("Desk", 40, 24, teak)
    desk.location = (0, 6, 0)

    wall = D.principled("Wall", D.lin("#e8dcc6"), rough=0.9)
    wl = plane("Wall", 60, 30, wall)
    wl.location = (0, 18, 6)
    wl.rotation_euler = (math.radians(90), 0, 0)
    # Diwali string lights, far behind: they become warm bokeh
    rnd = random.Random(11)
    cols = ["#ffb347", "#ffd36b", "#ff8c42", "#fff1c1"]
    bulbs = [D.principled(f"Bulb{i}", D.lin(c), emit=D.lin(c), emit_s=18.0) for i, c in enumerate(cols)]
    for strand in range(3):
        for i in range(34):
            x = -16 + i * 0.95
            z = 6.5 + strand * 2.2 - 0.9 * math.cos((x + strand) / 3.0)
            s = D.sphere("Bulb", (x * 1.3, 16.5 - strand * 1.2, z), (0.09, 0.09, 0.09), bulbs[rnd.randrange(4)], seg=12, rings=6)
            s.visible_shadow = False
    # red bahi-khata tied with thread, and a kulhad of chai
    cloth = D.principled("BahiCloth", D.lin("#a3161f"), rough=0.75, sheen=0.6, sheen_tint=D.lin("#ff9a8a"))
    pages = D.principled("Pages", D.lin("#f3e7c9"), rough=0.8)
    gold = D.principled("GoldFoil", D.lin("#d4a24a"), rough=0.25, coat=0.5)
    gold.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 1.0
    bx, by = -2.7, 1.2
    rounded_box("BahiPages", (2.3, 1.5, 0.34), pages, 0.04, (bx, by, 0.19), (0, 0, math.radians(18)))
    rounded_box("BahiCover", (2.45, 1.62, 0.06), cloth, 0.03, (bx, by, 0.39), (0, 0, math.radians(18)))
    rounded_box("BahiBack", (2.45, 1.62, 0.06), cloth, 0.03, (bx, by, 0.03), (0, 0, math.radians(18)))
    rounded_box("BahiBorder", (1.9, 1.1, 0.012), gold, 0.005, (bx, by, 0.425), (0, 0, math.radians(18)))
    a = math.radians(18)
    tie = [(bx + math.cos(a) * t - math.sin(a) * 0.0, by + math.sin(a) * t, 0.44 + 0.01 * math.sin(t * 9)) for t in np.linspace(-1.25, 1.25, 30)]
    D.tube("BahiTie", tie, 0.025, M["arm"], taper=False)
    clay = D.principled("Kulhad", D.lin("#b5653a"), rough=0.85, sss=0.1)
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.32, radius2=0.42, depth=0.7, location=(2.6, 1.6, 0.35))
    k = bpy.context.active_object
    k.data.materials.append(clay)
    for p in k.data.polygons:
        p.use_smooth = True
    chai = D.principled("Chai", D.lin("#9b5f2e"), rough=0.15, coat=1.0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.39, depth=0.02, location=(2.6, 1.6, 0.64))
    bpy.context.active_object.data.materials.append(chai)
    # phone, face up, screen dark until it buzzes
    body = D.principled("PhoneBody", D.lin("#11161b"), rough=0.2, coat=1.0)
    ph = rounded_box("Phone", (0.82, 1.62, 0.08), body, 0.06, (2.05, -0.7, 0.05), (0, 0, math.radians(-22)))
    scr = mat_img("Screen", PROPS / "phone.png", emit=0.0, rough=0.1)
    s = plane("PhoneScreen", 0.74, 1.5, scr)
    s.location = (0, 0, 0.042)
    s.parent = ph
    return ph, scr


def build_papers(M, n=10):
    rnd = random.Random(5)
    papers = []
    for i in range(n):
        m = mat_img(f"Sheet{i}", PROPS / f"sheet{i}.png", rough=0.7)
        p = plane(f"Paper{i}", 0.85, 1.1, m)
        sol = p.modifiers.new("s", "SOLIDIFY")
        sol.thickness = 0.008
        p.modifiers.new("sub", "SIMPLE_DEFORM").deform_method = "BEND"
        p.modifiers["sub"].angle = math.radians(rnd.uniform(-12, 12))
        p.modifiers["sub"].deform_axis = "Y"
        papers.append(p)
    # where they land around Dhaagu (x, y, rot)
    spots = [(-2.4, -1.2, 20), (-1.9, -2.2, -35), (2.3, -1.6, 50), (1.6, -2.6, -10), (-3.2, -0.2, 70),
             (3.3, -0.1, -60), (-1.2, -3.1, 15), (0.9, -3.3, -40), (-3.6, -1.9, 5), (3.7, -2.3, 30)]
    return papers, spots


# ------------------------------------------------------------------ Dhaagu with swappable expressions
def build_dhaagu(M, variants):
    root = D.empty("Hero", (0, 0, 0))
    body = D.empty("HeroBody", (0, 0, 0), root)
    D.build_spool(M, body)
    knot = D.build_marigold(M, body)
    groups = {}
    for vname, lk in variants.items():
        g = D.empty(f"V_{vname}", (0, 0, 0), body)
        face, eyes = D.build_face(M, g, lk)
        pivots, hands = D.build_arms(M, g, lk)
        D.build_extras(M, g, lk, hands)
        groups[vname] = dict(group=g, eyes=eyes, arms=pivots, hands=hands, objs=list(g.children_recursive))
    for o in list(bpy.context.scene.collection.objects):
        pass
    return root, body, knot, groups


def schedule(groups, frames, looks, talk):
    """Show one variant per frame: the look scheduled for that frame, or its talking twin."""
    active = []
    for f in range(1, frames + 1):
        base = [v for (start, v) in looks if start <= f][-1]
        active.append(base + ("_t" if talk[f] and base + "_t" in groups else ""))
    prev = None
    for f, v in enumerate(active, start=1):
        if v == prev:
            continue
        for name, g in groups.items():
            vis = name == v
            for o in g["objs"]:
                o.hide_render = not vis
                o.keyframe_insert("hide_render", frame=f)
        prev = v
    return active


# ------------------------------------------------------------------ main
def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", default="s2")
    ap.add_argument("--out", default="/tmp/film/")
    ap.add_argument("--size", type=int, default=1080)
    ap.add_argument("--samples", type=int, default=24)
    ap.add_argument("--range", default="")
    ap.add_argument("--frames", default="", help="comma list of single frames to (re)render, e.g. after a voiceover change")
    ap.add_argument("--still", type=int, default=0, help="render one frame only (for checks)")
    a = ap.parse_args(argv)
    S = SHOTS[a.shot]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    D.COLL = bpy.context.scene.collection
    scn = D.setup_scene(a.size, a.samples, transparent=False)
    scn.render.use_persistent_data = True
    # film budget: fewer bounces, light tree, denoiser does the rest
    scn.cycles.max_bounces = 5
    scn.cycles.diffuse_bounces = 2
    scn.cycles.glossy_bounces = 2
    scn.cycles.transmission_bounces = 4
    scn.cycles.volume_bounces = 0
    scn.cycles.adaptive_threshold = 0.02
    scn.cycles.use_light_tree = True
    scn.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    scn.cycles.denoising_prefilter = "ACCURATE"
    scn.cycles.samples = a.samples
    scn.render.use_motion_blur = True
    scn.render.motion_blur_shutter = 0.4
    scn.render.image_settings.color_mode = "RGB"
    for o in list(scn.objects):
        if o.name in ("Shadow",):
            bpy.data.objects.remove(o)
    scn.world.node_tree.nodes["Background"].inputs[1].default_value = 0.25
    scn.view_settings.exposure = 0.45
    M = D.build_materials()
    ph, screen = build_set(M)

    names = sorted({v for _, v in S["looks"]})
    variants = {}
    for n in names:
        lk = look(n)
        lk.tilt = 0
        variants[n] = lk
        if S["vo"]:
            t = copy.deepcopy(lk)
            t.mouth = TALK_MOUTH.get(lk.mouth, "o")
            variants[n + "_t"] = t
    root, body, knot, groups = build_dhaagu(M, variants)
    F = S["frames"]
    scn.frame_start, scn.frame_end = 1, F
    scn.render.fps = FPS
    talk = envelope(*(S["vo"] or (None, 0)), F)
    schedule(groups, F, S["looks"], talk)

    # idle life: breathing, marigold sway, blinks
    key(body, "scale", 2, [(f, 1 + 0.018 * math.sin(f / F * 2 * math.pi * max(1, F // 48))) for f in range(1, F + 1, 6)])
    key(knot, "rotation_euler", 1, [(f, math.radians(5 * math.sin(f / 20))) for f in range(1, F + 1, 4)])
    for g in groups.values():
        for e in g["eyes"]:
            for bf in range(30, F, 52):
                key(e, "scale", 1, [(bf - 1, 1), (bf + 1, 0.08), (bf + 3, 1)])
    if a.shot == "s1":  # dozing: slow lean and deep breaths
        key(root, "rotation_euler", 1, [(1, math.radians(-5)), (30, math.radians(-7)), (60, math.radians(-5))])
    # jumps with anticipation, squash on landing
    for jk in ("jump", "jump2"):
        if jk in S:
            f0, h = S[jk]
            key(body, "location", 2, [(f0 - 3, 0), (f0, -0.05), (f0 + 7, h), (f0 + 13, 0), (f0 + 20, 0)])
            key(body, "scale", 0, [(f0 - 3, 1), (f0, 1.06), (f0 + 5, 0.94), (f0 + 13, 1.1), (f0 + 17, 0.97), (f0 + 22, 1)])
            key(body, "scale", 1, [(f0 - 3, 1), (f0, 1.06), (f0 + 5, 0.94), (f0 + 13, 1.1), (f0 + 17, 0.97), (f0 + 22, 1)])
    # expression change pops on a squash
    for f0, _ in S["looks"][1:]:
        key(body, "scale", 2, [(f0 - 2, 1), (f0, 0.86), (f0 + 4, 1.06), (f0 + 8, 1)])
    if S.get("perk"):
        f0 = S["perk"]
        key(knot, "scale", None, [(f0 - 1, (1, 1, 1)), (f0 + 3, (1.35, 1.35, 1.35)), (f0 + 9, (1, 1, 1))])
    if S.get("wave"):
        for g in groups.values():
            piv = g["arms"][1]
            key(piv, "rotation_euler", 1, [(1, 0), (10, math.radians(18)), (20, math.radians(-12)), (30, math.radians(18)), (40, math.radians(-10)), (50, 0)])
    if S.get("confetti"):
        for g in groups.values():
            ex = [o for o in g["group"].children if o.name.startswith("Extras")]
            for e in ex:
                key(e, "location", 2, [(1, 2.5), (F, -0.6)], "LINEAR")
                key(e, "rotation_euler", 1, [(1, math.radians(-4)), (F, math.radians(4))], "LINEAR")

    # phone wakes up and buzzes
    if S.get("phone_on"):
        f0 = S["phone_on"]
        bsdf = screen.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Emission Strength"].default_value = 0.0
        bsdf.inputs["Emission Strength"].keyframe_insert("default_value", frame=max(1, f0 - 1))
        bsdf.inputs["Emission Strength"].default_value = 2.2
        bsdf.inputs["Emission Strength"].keyframe_insert("default_value", frame=f0)
        base = ph.location.copy()
        rnd = random.Random(2)
        for f in range(f0, min(F, f0 + 30), 2):
            key(ph, "location", None, [(f, (base.x + rnd.uniform(-0.03, 0.03), base.y + rnd.uniform(-0.03, 0.03), base.z))], "CONSTANT")
        key(ph, "location", None, [(min(F, f0 + 30), tuple(base))], "CONSTANT")

    # papers
    if S.get("papers"):
        papers, spots = build_papers(M)
        rnd = random.Random(9)
        for i, (p, (x, y, r)) in enumerate(zip(papers, spots)):
            land = (x, y, 0.012 + i * 0.002)
            land_rot = (0, 0, math.radians(r))
            stack = (3.0, -1.4, 0.02 + i * 0.016)
            stack_rot = (0, 0, math.radians(-14 + rnd.uniform(-2, 2)))
            mode = S["papers"]
            if mode == "fall":
                f0 = 4 + i * 5
                key(p, "location", None, [(1, (x * 0.6, y - 1, 9)), (f0, (x * 0.6, y - 1, 9)), (f0 + 26, land)])
                key(p, "rotation_euler", None, [(f0, (math.radians(rnd.uniform(-70, 70)), math.radians(rnd.uniform(-70, 70)), 0)), (f0 + 26, land_rot)])
            elif mode == "scattered":
                p.location, p.rotation_euler = land, land_rot
            elif mode == "thread":
                f0 = 58 + i * 3
                up = tuple(ARC[i])
                key(p, "location", None, [(1, land), (12 + i * 3, land), (28 + i * 3, up), (f0, up), (f0 + 20, stack)])
                key(p, "rotation_euler", None, [(1, land_rot), (28 + i * 3, (math.radians(80), 0, math.radians(r * 0.3))), (f0, (math.radians(80), 0, math.radians(r * 0.3))), (f0 + 20, stack_rot)])
            elif mode == "stack":
                p.location, p.rotation_euler = stack, stack_rot
        if S["papers"] == "thread":
            # the hero moment: one red thread from Dhaagu's raised hand through every sheet
            g = groups["hello"]
            hand = g["hands"][1]
            pts = [hand]
            for i in range(len(spots)):
                pts.append(Vector(ARC[i]) + Vector((0, -0.06, 0)))
            smooth = []
            for i in range(len(pts) - 1):
                a_, b_ = pts[i], pts[i + 1]
                for t in np.linspace(0, 1, 12, endpoint=False):
                    m = a_.lerp(b_, t)
                    m.z += 0.35 * math.sin(math.pi * t)
                    smooth.append(tuple(m))
            smooth.append(tuple(pts[-1]))
            red = D.principled("RedThread", D.lin("#d62a33"), rough=0.45, sss=0.3, sss_r=(1, 0.2, 0.2), sheen=0.6, emit=D.lin("#ff3b3b"), emit_s=0.15)
            th = D.tube("Thread", smooth, 0.035, red, taper=False)
            cu = th.data
            cu.bevel_factor_mapping_end = "SPLINE"
            cu.bevel_factor_end = 0.0
            cu.keyframe_insert("bevel_factor_end", frame=14)
            cu.bevel_factor_end = 1.0
            cu.keyframe_insert("bevel_factor_end", frame=56)
            cu.bevel_factor_start = 0.0
            cu.keyframe_insert("bevel_factor_start", frame=64)
            cu.bevel_factor_start = 1.0
            cu.keyframe_insert("bevel_factor_start", frame=92)
            for g in groups.values():
                piv = g["arms"][1]
                key(piv, "rotation_euler", 1, [(1, 0), (12, math.radians(12)), (56, math.radians(-10)), (70, 0)])

    # camera on rails with a look-at target and focus pull
    cam = scn.camera
    tgt = D.empty("CamTarget", (0, 0, 2))
    con = cam.constraints.new("TRACK_TO")
    con.target = tgt
    con.track_axis, con.up_axis = "TRACK_NEGATIVE_Z", "UP_Y"
    cam.data.dof.use_dof = True
    cam.data.dof.focus_object = tgt
    cam.data.dof.aperture_fstop = 1.0
    cam.data.sensor_width = 36
    for f, pos, target, lens in S["cam"]:
        if pos[0] == "orbit":
            _, ang, dist, h = pos
            pos = (dist * math.sin(math.radians(ang)), -dist * math.cos(math.radians(ang)), h)
        key(cam, "location", None, [(f, pos)])
        key(tgt, "location", None, [(f, target)])
        key(cam.data, "lens", None, [(f, lens)])
    if S.get("shake"):
        f0, f1 = S["shake"]
        rnd = random.Random(4)
        for f in range(f0, f1, 2):
            amp = 0.06 * (1 - (f - f0) / (f1 - f0))
            key(tgt, "location", None, [(f, (rnd.uniform(-amp, amp), rnd.uniform(-amp, amp), 2.0 + rnd.uniform(-amp, amp)))])

    Path(a.out).mkdir(parents=True, exist_ok=True)
    scn.render.filepath = a.out
    if a.still:
        scn.frame_set(a.still)
        scn.render.filepath = str(Path(a.out) / f"still-{a.shot}-{a.still:04d}.png")
        bpy.ops.render.render(write_still=True)
        return
    if a.frames:
        for f in sorted({int(x) for x in a.frames.split(",") if x}):
            scn.frame_set(f)
            scn.render.filepath = str(Path(a.out) / f"{f:04d}.png")
            bpy.ops.render.render(write_still=True)
        return
    if a.range:
        s0, s1 = map(int, a.range.split("-"))
        scn.frame_start, scn.frame_end = s0, s1
    bpy.ops.render.render(animation=True)
    (Path(a.out) / "shot.json").write_text(json.dumps({"shot": a.shot, "frames": F, "vo": S["vo"]}))


if __name__ == "__main__":
    main()
