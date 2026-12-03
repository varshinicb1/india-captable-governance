"""Dhaagu in 3D: the film-quality version of the Stakethread mascot, built and rendered in Blender (free).

Same character as design/mascot/dhaagu.py (that file is still the source for the vector stickers and
Rive); this one builds a lit, shaded 3D model from the same model sheet and the same 14 Looks:
  * thread winding with real fibre grooves, a fuzzy sheen and the ledger-rule bands,
  * varnished sandalwood flanges with grain,
  * a genda topknot made of ~260 individual petals with subsurface glow,
  * wet eyes (sclera, iris, pupil, catchlights) that track a gaze, lids, brows and a real mouth,
  * thread arms with marigold knot hands,
  * key, fill and two rim lights, soft contact shadow on a transparent background (works on light and dark).

Run with Blender 4.2 LTS (headless):
    blender -b -P design/mascot/3d/dhaagu3d.py -- --look hello --out out/hello.png --size 1024 --samples 160
    blender -b -P design/mascot/3d/dhaagu3d.py -- --look hello --anim wave --out out/hello_ --size 384 --samples 24
See design/mascot/3d/render_all.sh for the full set (stills, loops, character sheet).
"""
from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dhaagu import ARMS, LOOKS, Look  # noqa: E402  (same Looks and arm poses as the vector art)

# ---------------------------------------------------------------- palette (sRGB hex, from dhaagu.py)
INK = "#1b2733"
INK_DEEP = "#0d151d"
INK_LIGHT = "#2d4459"
SANDAL = "#f1ddb4"
SANDAL_DEEP = "#cfa76a"
MARIGOLD = "#f2a516"
MARIGOLD_DEEP = "#d9800b"
MARIGOLD_LIGHT = "#ffd36b"
CREAM = "#fff6e6"
CORAL = "#ff7a59"
TONGUE = "#ff8f73"
RED = "#e5484d"
GREEN = "#3fae7f"
LEAF = "#4f8a3c"


def lin(hex_: str, a: float = 1.0):
    h = hex_.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i : i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, a)


# ---------------------------------------------------------------- geometry of the model sheet
# SVG artboard 512 x 512, feet on y = 452, centre x = 256. One Blender unit = 100 SVG px.
WIND_Z0, WIND_Z1 = 0.54, 2.92  # winding between the flanges
FLANGE_R = 1.32


def r_wind(z: float) -> float:
    t = max(0.0, min(1.0, (z - WIND_Z0) / (WIND_Z1 - WIND_Z0)))
    return 0.88 + 0.22 * math.sin(math.pi * t)


def dr_dz(z: float) -> float:
    t = max(0.0, min(1.0, (z - WIND_Z0) / (WIND_Z1 - WIND_Z0)))
    return 0.22 * math.pi * math.cos(math.pi * t) / (WIND_Z1 - WIND_Z0)


def body_xz(x: float, y: float):
    return (x - 256) / 100, (452 - y) / 100


def face_xz(x: float, y: float):
    """The face group in the SVG is scaled 1.15 about (256, 270)."""
    return body_xz(256 + (x - 256) * 1.15, 270 + (y - 256) * 1.15)


def surf(X: float, Z: float, off: float = 0.0):
    """Point on the front of the winding at screen position (X, Z), pushed `off` along the normal."""
    r = r_wind(Z)
    s = max(-0.98, min(0.98, X / r))
    th = math.asin(s)
    n = Vector((math.sin(th), -math.cos(th), -dr_dz(Z))).normalized()
    p = Vector((r * math.sin(th), -r * math.cos(th), Z))
    return p + n * off, n


def basis(n: Vector) -> Matrix:
    up = Vector((0, 0, 1))
    x = up.cross(n)
    if x.length < 1e-4:
        x = Vector((1, 0, 0))
    x.normalize()
    y = n.cross(x).normalized()
    m = Matrix((x, y, n)).transposed()
    return m.to_4x4()


def quad(p0, c, p1, n=24):
    return [
        (
            (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0],
            (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1],
        )
        for t in (i / (n - 1) for i in range(n))
    ]


# ---------------------------------------------------------------- scene helpers
COLL = None


def link(obj):
    COLL.objects.link(obj)
    return obj


def parent(obj, par):
    mw = obj.matrix_world.copy()
    obj.parent = par
    obj.matrix_parent_inverse = par.matrix_world.inverted()
    obj.matrix_world = mw
    return obj


def empty(name, loc=(0, 0, 0), par=None):
    e = bpy.data.objects.new(name, None)
    e.location = loc
    link(e)
    bpy.context.view_layer.update()
    if par:
        parent(e, par)
    return e


def mesh_obj(name, bm, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    me.materials.append(mat)
    return link(bpy.data.objects.new(name, me))


def sphere(name, loc, scale, mat, seg=48, rings=24, mtx=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    o = mesh_obj(name, bm, mat)
    o.scale = scale
    if mtx is not None:
        o.matrix_world = mtx @ Matrix.Diagonal((*scale, 1.0))
    else:
        o.location = loc
    return o


def tube(name, pts3, bevel, mat, closed=False, taper=False):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = bevel
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts3) - 1)
    for i, p in enumerate(pts3):
        sp.points[i].co = (*p, 1)
        if taper:
            t = i / (len(pts3) - 1)
            sp.points[i].radius = 0.55 + 0.45 * math.sin(math.pi * min(1, t * 1.2 + 0.1))
    sp.use_cyclic_u = closed
    o = link(bpy.data.objects.new(name, cu))
    cu.materials.append(mat)
    o.data.splines[0].use_smooth = True
    return o


def face_tube(name, svg_pts, bevel, mat, off=0.03, face=True, closed=False, taper=True):
    pts = []
    for x, y in svg_pts:
        X, Z = (face_xz if face else body_xz)(x, y)
        p, _ = surf(X, Z, off)
        pts.append(p)
    return tube(name, pts, bevel, mat, closed=closed, taper=taper)


def decal(name, svg_poly, off, mat, face=True, bulge=0.0):
    """A filled shape lying on the winding (mouth, tongue). Fan-triangulated around its centroid."""
    to = face_xz if face else body_xz
    cx = sum(p[0] for p in svg_poly) / len(svg_poly)
    cy = sum(p[1] for p in svg_poly) / len(svg_poly)
    bm = bmesh.new()
    rings = 6
    centre = bm.verts.new(surf(*to(cx, cy), off + bulge)[0])
    prev = None
    ring_verts = []
    for k in range(1, rings + 1):
        f = k / rings
        ring = []
        for x, y in svg_poly:
            px, py = cx + (x - cx) * f, cy + (y - cy) * f
            ring.append(bm.verts.new(surf(*to(px, py), off + bulge * (1 - f * f))[0]))
        ring_verts.append(ring)
    n = len(svg_poly)
    for i in range(n):
        bm.faces.new((centre, ring_verts[0][i], ring_verts[0][(i + 1) % n]))
    for k in range(rings - 1):
        a, b = ring_verts[k], ring_verts[k + 1]
        for i in range(n):
            bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm, mat)


def shape_obj(name, pts2, mat, extrude=0.03, bevel=0.012, mtx=None):
    """A flat closed outline (heart, star, lens) extruded and bevelled. Local XY plane, faces +Z."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = 4
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts2) - 1)
    for i, (x, y) in enumerate(pts2):
        sp.points[i].co = (x, y, 0, 1)
    sp.use_cyclic_u = True
    cu.materials.append(mat)
    o = link(bpy.data.objects.new(name, cu))
    if mtx is not None:
        o.matrix_world = mtx
    return o


def pillow(name, pts2, mat, depth=0.06, mtx=None, rings=8):
    """An inflated, balloon-like version of a flat outline (hearts, stars, sparkles). Local XY, faces +Z."""
    cx = sum(p[0] for p in pts2) / len(pts2)
    cy = sum(p[1] for p in pts2) / len(pts2)
    bm = bmesh.new()
    n = len(pts2)
    sides = []
    for sgn in (1, -1):
        rs = []
        for k in range(rings + 1):
            f = 1 - k / rings  # 1 = rim, 0 = centre
            h = sgn * depth * math.sqrt(max(0.0, 1 - f * f)) ** 0.8
            if k == rings:
                rs.append([bm.verts.new((cx, cy, h))])
            else:
                rs.append([bm.verts.new((cx + (x - cx) * f, cy + (y - cy) * f, h)) for x, y in pts2])
        sides.append(rs)
    for si, rs in enumerate(sides):
        for k in range(rings - 1):
            a, b = rs[k], rs[k + 1]
            for i in range(n):
                q = (a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])
                bm.faces.new(q if si == 0 else q[::-1])
        a, c = rs[rings - 1], rs[rings][0]
        for i in range(n):
            t = (a[i], a[(i + 1) % n], c)
            bm.faces.new(t if si == 0 else t[::-1])
    # stitch the two rims together
    top, bot = sides[0][0], sides[1][0]
    for i in range(n):
        bm.faces.new((top[(i + 1) % n], top[i], bot[i], bot[(i + 1) % n]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj(name, bm, mat)
    o.modifiers.new("sub", "SUBSURF").levels = 1
    if mtx is not None:
        o.matrix_world = mtx
    return o


def heart_pts(s, n=72):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x * s / 16, y * s / 16 + s * 0.1))
    return pts


def star_pts(r1, r2, k=5, rot=0.0):
    out = []
    for i in range(2 * k):
        r = r1 if i % 2 == 0 else r2
        a = math.pi / 2 + rot + i * math.pi / k
        out.append((r * math.cos(a), r * math.sin(a)))
    return out


def sparkle_pts(s, n=10):
    pts = []
    corners = [(0, s), (s, 0), (0, -s), (-s, 0)]
    for i in range(4):
        a, b = corners[i], corners[(i + 1) % 4]
        for p in quad(a, (0.18 * (a[0] + b[0]) * 0.5 / 0.5 * 0.5, 0.18 * (a[1] + b[1])), b, n)[:-1]:
            pts.append(p)
    return pts


def text_obj(name, body, size, mat, loc, font="/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf", extrude=0.06, rot_y=0.0, bevel=0.018):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    try:
        cu.font = bpy.data.fonts.load(font, check_existing=True)
    except Exception:
        pass
    cu.size = size
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = 4
    cu.align_x = "CENTER"
    cu.materials.append(mat)
    o = link(bpy.data.objects.new(name, cu))
    o.location = loc
    o.rotation_euler = (math.pi / 2, rot_y, 0)
    return o


# ---------------------------------------------------------------- materials
def _nodes(m):
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    return nt, bsdf, out


def principled(name, color, rough=0.5, sss=0.0, sss_r=(1, 0.4, 0.2), coat=0.0, coat_r=0.05, sheen=0.0, sheen_tint=(1, 1, 1, 1), emit=None, emit_s=0.0, trans=0.0, ior=1.45, spec=0.5):
    m = bpy.data.materials.new(name)
    nt, b, _ = _nodes(m)
    i = b.inputs
    i["Base Color"].default_value = color
    i["Roughness"].default_value = rough
    i["Subsurface Weight"].default_value = sss
    i["Subsurface Radius"].default_value = sss_r
    i["Subsurface Scale"].default_value = 0.05
    i["Coat Weight"].default_value = coat
    i["Coat Roughness"].default_value = coat_r
    i["Sheen Weight"].default_value = sheen
    i["Sheen Tint"].default_value = sheen_tint
    i["Transmission Weight"].default_value = trans
    i["IOR"].default_value = ior
    i["Specular IOR Level"].default_value = spec
    if emit:
        i["Emission Color"].default_value = emit
        i["Emission Strength"].default_value = emit_s
    return m


def thread_material(name="Thread", scale=1.0):
    """Ink thread: fine fibre grooves (bump), the ledger bands every 15 px, and a fuzzy cloth sheen."""
    m = principled(name, lin(INK), rough=0.6, sheen=0.35, sheen_tint=lin("#7f9bb8"), spec=0.4)
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    fine = nt.nodes.new("ShaderNodeTexWave")
    fine.wave_type, fine.bands_direction = "BANDS", "Z"
    fine.inputs["Scale"].default_value = 30 * scale
    fine.inputs["Distortion"].default_value = 1.2
    fine.inputs["Detail"].default_value = 3
    nt.links.new(tc.outputs["Object"], fine.inputs["Vector"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 160
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    mix_h = nt.nodes.new("ShaderNodeMath")
    mix_h.operation = "MULTIPLY_ADD"
    nt.links.new(noise.outputs["Fac"], mix_h.inputs[0])
    mix_h.inputs[1].default_value = 0.35
    nt.links.new(fine.outputs["Fac"], mix_h.inputs[2])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.01
    nt.links.new(mix_h.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs[0], b.inputs["Normal"])
    # ledger bands: a slightly lighter strand every 0.15 units
    band = nt.nodes.new("ShaderNodeTexWave")
    band.wave_type, band.bands_direction, band.wave_profile = "BANDS", "Z", "SAW"
    band.inputs["Scale"].default_value = 6.7 * scale
    nt.links.new(tc.outputs["Object"], band.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.86
    ramp.color_ramp.elements[0].color = lin(INK)
    ramp.color_ramp.elements[1].position = 0.94
    ramp.color_ramp.elements[1].color = lin("#355069")
    nt.links.new(band.outputs["Fac"], ramp.inputs[0])
    # fibre colour variation
    var = nt.nodes.new("ShaderNodeMix")
    var.data_type = "RGBA"
    var.blend_type = "MULTIPLY"
    var.inputs[0].default_value = 0.25
    nt.links.new(ramp.outputs[0], var.inputs[6])
    nt.links.new(fine.outputs["Color"], var.inputs[7])
    nt.links.new(var.outputs[2], b.inputs["Base Color"])
    return m


def wood_material():
    m = principled("Sandalwood", lin(SANDAL), rough=0.42, sss=0.08, sss_r=(1, 0.6, 0.3), coat=0.6, coat_r=0.12)
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    w = nt.nodes.new("ShaderNodeTexWave")
    w.wave_type, w.rings_direction = "RINGS", "Z"
    w.inputs["Scale"].default_value = 5.5
    w.inputs["Distortion"].default_value = 1.5
    w.inputs["Detail"].default_value = 2
    w.inputs["Detail Scale"].default_value = 1.2
    nt.links.new(tc.outputs["Object"], w.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = lin("#ecc98f")
    ramp.color_ramp.elements[1].color = lin("#c08a4c")
    ramp.color_ramp.elements[0].position = 0.25
    nt.links.new(w.outputs["Fac"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], b.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.15
    nt.links.new(w.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs[0], b.inputs["Normal"])
    return m


def petal_material():
    """Marigold petals: each petal gets its own shade (Object Info random), lit from inside by SSS."""
    m = principled("Petal", lin(MARIGOLD), rough=0.45, sss=0.12, sss_r=(1, 0.5, 0.05), sheen=0.15, sheen_tint=lin("#ffd060"))
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    info = nt.nodes.new("ShaderNodeObjectInfo")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.elements[0].color = lin("#ff5a00")
    cr.elements[1].color = lin("#ffb800")
    e = cr.elements.new(0.55)
    e.color = lin("#ff8400")
    nt.links.new(info.outputs["Random"], ramp.inputs[0])
    # petal tips are lighter
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "SCREEN"
    nt.links.new(sep.outputs["Z"], mix.inputs[0])
    nt.links.new(ramp.outputs[0], mix.inputs[6])
    mix.inputs[7].default_value = lin("#2a1600")
    nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    return m


def blush_material():
    m = bpy.data.materials.new("Blush")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    pr = nt.nodes.new("ShaderNodeBsdfPrincipled")
    pr.inputs["Base Color"].default_value = lin(CORAL)
    pr.inputs["Roughness"].default_value = 0.6
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "SPHERICAL"
    nt.links.new(tc.outputs["Object"], grad.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (0.62, 0.62, 0.62, 1)
    nt.links.new(grad.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(pr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    m.blend_method = "BLEND"
    return m


def iris_material():
    """Big friendly iris: near-black pupil, deep warm brown, glowing lighter at the bottom (light
    passing through the cornea), no hard limbal ring. Under a clear coat for the wet look."""
    m = principled("Iris", lin("#3a2210"), rough=0.35, coat=1.0, coat_r=0.0)
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(sep.outputs["X"], comb.inputs["X"])
    nt.links.new(sep.outputs["Y"], comb.inputs["Y"])
    ln = nt.nodes.new("ShaderNodeVectorMath")
    ln.operation = "LENGTH"
    nt.links.new(comb.outputs[0], ln.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    cr.interpolation = "EASE"
    cr.elements[0].position = 0.0
    cr.elements[0].color = lin("#07070a")
    cr.elements[1].position = 1.0
    cr.elements[1].color = lin("#1c120b")
    for pos, col in ((0.46, "#07070a"), (0.56, "#2b180b"), (0.86, "#4a2c14")):
        e = cr.elements.new(pos)
        e.color = lin(col)
    nt.links.new(ln.outputs["Value"], ramp.inputs[0])
    # warm glow in the lower half of the iris ring
    low = nt.nodes.new("ShaderNodeMapRange")
    low.inputs["From Min"].default_value = 0.0
    low.inputs["From Max"].default_value = -0.9
    nt.links.new(sep.outputs["Y"], low.inputs["Value"])
    ring = nt.nodes.new("ShaderNodeMapRange")
    ring.interpolation_type = "SMOOTHSTEP"
    ring.inputs["From Min"].default_value = 0.45
    ring.inputs["From Max"].default_value = 0.62
    nt.links.new(ln.outputs["Value"], ring.inputs["Value"])
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    nt.links.new(low.outputs[0], mul.inputs[0])
    nt.links.new(ring.outputs[0], mul.inputs[1])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    nt.links.new(mul.outputs[0], mix.inputs[0])
    nt.links.new(ramp.outputs[0], mix.inputs[6])
    mix.inputs[7].default_value = lin("#b9762f")
    nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    return m


def build_materials():
    M = {}
    M["thread"] = thread_material()
    M["arm"] = thread_material("ThreadArm", scale=3.0)
    M["wood"] = wood_material()
    M["petal"] = petal_material()
    M["leaf"] = principled("Leaf", lin("#3f7a2e"), rough=0.4, sss=0.15, sss_r=(0.4, 1, 0.3), coat=0.3)
    M["knot"] = thread_material("Knot", scale=4.0)
    kb = M["knot"].node_tree.nodes["Principled BSDF"]
    # re-tint the knot material marigold (its colour chain ends in the Mix node)
    for l in list(M["knot"].node_tree.links):
        if l.to_socket == kb.inputs["Base Color"]:
            M["knot"].node_tree.links.remove(l)
    kb.inputs["Base Color"].default_value = lin(MARIGOLD)
    kb.inputs["Subsurface Weight"].default_value = 0.3
    kb.inputs["Subsurface Radius"].default_value = (1, 0.5, 0.1)
    kb.inputs["Sheen Tint"].default_value = lin("#ffe7b0")
    M["sclera"] = principled("Sclera", lin("#f7f2e8"), rough=0.4, sss=0.35, sss_r=(1, 0.6, 0.5), coat=0.6, coat_r=0.04)
    M["iris"] = iris_material()
    M["catch"] = principled("Catchlight", (1, 1, 1, 1), emit=(1, 1, 1, 1), emit_s=4.0)
    M["cream"] = principled("Cream", lin(CREAM), rough=0.38, sss=0.3, sss_r=(1, 0.7, 0.5), coat=0.4)
    M["mouth"] = principled("Mouth", lin("#3b0d14"), rough=0.5, sss=0.2, sss_r=(1, 0.2, 0.2))
    M["tongue"] = principled("Tongue", lin(TONGUE), rough=0.35, sss=0.5, sss_r=(1, 0.3, 0.25), coat=0.5)
    M["blush"] = blush_material()
    M["glass"] = principled("Tear", lin("#9ad8ff"), rough=0.05, sss=0.5, sss_r=(0.5, 0.8, 1), coat=1.0, coat_r=0.0)
    M["drop"] = M["glass"]
    M["coral"] = principled("Coral", lin(CORAL), rough=0.25, sss=0.3, sss_r=(1, 0.3, 0.2), coat=1.0)
    M["gold"] = principled("Gold", lin(MARIGOLD), rough=0.25, sss=0.2, coat=1.0, coat_r=0.02)
    M["green"] = principled("Green", lin(GREEN), rough=0.25, coat=1.0)
    M["red"] = principled("Red", lin(RED), rough=0.25, coat=1.0)
    M["lens"] = principled("Shades", lin("#0a0f14"), rough=0.08, coat=1.0, coat_r=0.0, spec=0.8)
    M["white"] = principled("White", lin("#ffffff"), rough=0.3, coat=0.6)
    M["paper"] = principled("Paper", lin("#fffaf0"), rough=0.7, sss=0.15)
    M["inkline"] = principled("InkLine", lin(INK_LIGHT), rough=0.6)
    M["spark"] = principled("Sparkle", lin(MARIGOLD_LIGHT), rough=0.3, emit=lin(MARIGOLD), emit_s=6.0)
    M["glasslens"] = principled("SpecLens", (1, 1, 1, 1), rough=0.0, trans=1.0, ior=1.2)
    M["zz"] = principled("Zzz", lin("#c9d6ff"), rough=0.3, sss=0.3, coat=0.8, emit=lin("#c9d6ff"), emit_s=0.3)
    M["confetti"] = [principled(f"Conf{i}", lin(c), rough=0.3, coat=0.8) for i, c in enumerate((MARIGOLD, CORAL, "#4fbf8f", "#6aa8ff", "#c86bff"))]
    return M


# ---------------------------------------------------------------- the character
def build_spool(M, root):
    bm = bmesh.new()
    seg, rows = 96, 64
    rings = []
    for j in range(rows + 1):
        z = WIND_Z0 - 0.02 + (WIND_Z1 - WIND_Z0 + 0.04) * j / rows
        r = r_wind(z)
        rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
    for j in range(rows):
        for i in range(seg):
            bm.faces.new((rings[j][i], rings[j][(i + 1) % seg], rings[j + 1][(i + 1) % seg], rings[j + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    wind = parent(mesh_obj("Winding", bm, M["thread"]), root)

    for name, z0, z1 in (("FlangeBottom", 0.12, 0.54), ("FlangeTop", 2.92, 3.34)):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=96, radius1=FLANGE_R, radius2=FLANGE_R, depth=z1 - z0)
        o = mesh_obj(name, bm, M["wood"])
        o.location = (0, 0, (z0 + z1) / 2)
        bv = o.modifiers.new("bevel", "BEVEL")
        bv.width, bv.segments, bv.limit_method = 0.17, 8, "ANGLE"
        o.modifiers.new("ws", "WEIGHTED_NORMAL")
        bpy.context.view_layer.update()
        parent(o, root)

    for x in (-0.4, 0.4):
        f = sphere(f"Foot{x}", (x, -0.08, 0.09), (0.27, 0.32, 0.13), M["thread"])
        bpy.context.view_layer.update()
        parent(f, root)
    return wind


def build_marigold(M, root):
    knot = empty("Topknot", (0, 0, 3.34), root)
    rnd = random.Random(7)
    # one cupped, ruffled petal
    bm = bmesh.new()
    nu, nv = 9, 7
    PL = 0.22
    grid = []
    for j in range(nv):
        v = j / (nv - 1)
        row = []
        for i in range(nu):
            u = i / (nu - 1) * 2 - 1
            # fan-shaped petal, widest near the frilly rounded tip
            w = 0.085 * (0.35 + 0.65 * math.sin(math.pi * 0.5 * min(1.0, v * 1.25))) * (1 - 0.35 * max(0.0, v - 0.8) / 0.2 * abs(u) ** 0.5)
            x = u * w
            z = v * PL * (1 - 0.18 * u * u * v)
            y = -0.05 * (1 - u * u) * math.sin(math.pi * v * 0.7) + 0.018 * math.sin(9 * u + v * 4) * v * v
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for j in range(nv - 1):
        for i in range(nu - 1):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    me = bpy.data.meshes.new("Petal")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(M["petal"])
    centre = Vector((0, 0, 3.34 + 0.36))
    n = 560
    golden = math.pi * (3 - math.sqrt(5))
    for k in range(n):
        zz = 1 - 2 * (k + 0.5) / n
        if zz < -0.45:
            continue
        rr = math.sqrt(1 - zz * zz)
        a = k * golden
        d = Vector((rr * math.cos(a), rr * math.sin(a), zz * 0.85)).normalized()
        o = link(bpy.data.objects.new(f"petal{k}", me))
        q = Vector((0, 0, 1)).rotation_difference(d)
        o.rotation_mode = "QUATERNION"
        roll = Matrix.Rotation(rnd.uniform(-math.pi, math.pi), 4, "Z")
        o.matrix_world = Matrix.Translation(centre + d * (0.2 + 0.06 * rnd.random())) @ q.to_matrix().to_4x4() @ roll @ Matrix.Diagonal((1, 1, 1, 1)) * 1
        s = 0.85 + 0.45 * rnd.random() * (0.6 + 0.4 * (1 - abs(zz)))
        o.scale = (s, s, s)
        bpy.context.view_layer.update()
        parent(o, knot)
    core = sphere("KnotCore", tuple(centre), (0.26, 0.26, 0.22), M["petal"])
    bpy.context.view_layer.update()
    parent(core, knot)
    # two leaves
    for side in (-1, 1):
        bm = bmesh.new()
        pts = []
        L = 0.46
        for j in range(9):
            v = j / 8
            w = 0.13 * math.sin(math.pi * v ** 0.8) ** 1.2
            pts.append((v * L, w, 0.03 * math.sin(math.pi * v)))
        verts_top = [bm.verts.new((x, y, z)) for x, y, z in pts]
        verts_bot = [bm.verts.new((x, -y, z)) for x, y, z in pts]
        mid = [bm.verts.new((x, 0, z + 0.025)) for x, _, z in pts]
        for j in range(8):
            bm.faces.new((mid[j], mid[j + 1], verts_top[j + 1], verts_top[j]))
            bm.faces.new((verts_bot[j], verts_bot[j + 1], mid[j + 1], mid[j]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        leaf = mesh_obj(f"Leaf{side}", bm, M["leaf"])
        leaf.modifiers.new("solid", "SOLIDIFY").thickness = 0.015
        leaf.modifiers.new("sub", "SUBSURF").levels = 2
        leaf.location = (side * 0.08, 0.05, 3.42)
        leaf.rotation_euler = (math.radians(-90), math.radians(-24 if side > 0 else 204), math.radians(-18 * side))
        if side < 0:
            leaf.rotation_euler = (math.radians(90), math.radians(-156), math.radians(18))
        bpy.context.view_layer.update()
        parent(leaf, knot)
    return knot


def build_eye(M, face, name, cx, cy, kind, gaze, side):
    X, Z = face_xz(cx, cy)
    p, n = surf(X, Z, 0.0)
    e = empty(name, tuple(p), face)
    e.matrix_world = Matrix.Translation(p) @ basis(n)
    bpy.context.view_layer.update()
    W = e.matrix_world

    def put(o, local, scale=(1, 1, 1)):
        o.matrix_world = W @ Matrix.Translation(local) @ Matrix.Diagonal((*scale, 1))
        bpy.context.view_layer.update()
        parent(o, e)
        return o

    gx, gy = gaze
    if kind == "wink" and side == "L":
        kind = "open"
    if kind in ("open", "wide", "side", "star", "tear"):
        # Friendly, animated-film eyes: big dark irises that fill most of the eye, a soft
        # upper lid, and one large catchlight on the key-light side (no staring white rims).
        rx, ry, d = (0.25, 0.3, 0.14) if kind != "wide" else (0.29, 0.35, 0.16)
        sph = sphere(name + "Sclera", (0, 0, 0), (1, 1, 1), M["sclera"])
        put(sph, (0, 0, -d * 0.35), (rx, ry, d))
        if kind == "side":
            gx = 1 if gx >= 0 else -1
        # a touch of convergence so both eyes look at the viewer, not past them
        conv = 0.035 if side == "L" else -0.035
        ix, iy = gx * rx * 0.3 + conv, -gy * ry * 0.3 - 0.012
        k = max(0.0, 1 - (ix / rx) ** 2 - (iy / ry) ** 2)
        iz = -d * 0.35 + d * math.sqrt(k)
        if kind == "star":
            st = pillow(name + "Star", star_pts(0.16, 0.08), M["gold"], depth=0.04)
            put(st, (ix, iy, iz + 0.01))
        else:
            ir = 0.175 if kind != "wide" else 0.13
            iris = sphere(name + "Iris", (0, 0, 0), (1, 1, 1), M["iris"])
            put(iris, (ix, iy, iz - d * 0.3), (ir, ir * 1.04, d * 0.33))
            big = 0.06 if kind != "wide" else 0.045
            for (ox, oy, r) in ((-0.36, 0.38, big), (0.4, -0.42, big * 0.38)):
                c = sphere(name + "Catch", (0, 0, 0), (1, 1, 1), M["catch"], seg=24, rings=12)
                put(c, (ix + ox * ir, iy + oy * ir, iz + 0.022), (r, r * 1.1, 0.012))
        if kind in ("open", "tear", "star"):
            # soft upper lid: covers the top of the eye and tilts down at the outer corner
            bm = bmesh.new()
            bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=1.0)
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0.72, 0), plane_no=(0, 1, 0), clear_inner=True)
            lid = mesh_obj(name + "UpperLid", bm, M["thread"])
            tilt = math.radians(-7 if side == "L" else 7)
            lid.matrix_world = W @ Matrix.Translation((0, 0, -d * 0.35)) @ Matrix.Rotation(tilt, 4, "Z") @ Matrix.Diagonal((rx * 1.07, ry * 1.07, d * 1.25, 1))
            bpy.context.view_layer.update()
            parent(lid, e)
        if kind == "side":
            bm = bmesh.new()
            bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=1.0)
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, -0.05, 0), plane_no=(0, 1, 0), clear_inner=True)
            lid = mesh_obj(name + "Lid", bm, M["thread"])
            put(lid, (0, 0, -d * 0.35), (rx * 1.06, ry * 1.06, d * 1.18))
            # cream lash line along the lid
            pts = []
            for i in range(25):
                t = -1 + 2 * i / 24
                lx = t * rx * 1.02
                ly = -0.05 * ry * 1.06 - 0.02 * (1 - t * t)
                kk = max(0.0, 1 - (lx / (rx * 1.06)) ** 2 - (ly / (ry * 1.06)) ** 2)
                pts.append((W @ Vector((lx, ly, -d * 0.35 + d * 1.18 * math.sqrt(kk) + 0.005)))[:])
            parent(tube(name + "Lash", pts, 0.018, M["cream"]), e)
        if kind == "tear":
            pts = [face_xz(x, y) for x, y in quad((cx - 18, cy + 20), (cx - 22, cy + 38), (cx - 14, cy + 50), 16)]
            t = tube(name + "TearTrail", [surf(a, b, 0.04)[0] for a, b in pts], 0.035, M["glass"], taper=True)
            parent(t, face)
            p2, n2 = surf(*pts[-1], 0.07)
            drop = sphere(name + "Drop", tuple(p2), (0.06, 0.06, 0.075), M["glass"])
            bpy.context.view_layer.update()
            parent(drop, face)
    elif kind in ("happy", "closed", "wink"):
        if kind == "happy":
            pts = quad((cx - 20, cy + 6), (cx, cy - 22), (cx + 20, cy + 6))
            bev = 0.05
        elif kind == "closed":
            pts = quad((cx - 19, cy), (cx, cy + 14), (cx + 19, cy))
            bev = 0.04
        else:
            pts = quad((cx - 20, cy + 2), (cx, cy - 14), (cx + 20, cy + 2))
            bev = 0.045
        parent(face_tube(name + "Arc", pts, bev, M["cream"], off=0.035), e)
    elif kind == "heart":
        h = pillow(name + "Heart", heart_pts(0.3), M["coral"], depth=0.09)
        put(h, (0, 0, 0.04))
        c = sphere(name + "Catch", (0, 0, 0), (1, 1, 1), M["catch"], seg=16, rings=8)
        put(c, (-0.09, 0.09, 0.13), (0.04, 0.04, 0.01))
    return e


BROWS = {
    "soft": ((-14, 2, 14, -2), (-14, -2, 14, 2)),
    "up": ((-14, -2, 14, -8), (-14, -8, 14, -2)),
    "raised": ((-14, -10, 14, -14), (-14, -2, 14, 2)),
    "worried": ((-14, -8, 14, 4), (-14, 4, 14, -8)),
    "angry": ((-14, -6, 14, 6), (-14, 6, 14, -6)),
    "flat": ((-14, 0, 14, 0), (-14, 0, 14, 0)),
}


def build_face(M, root, look: Look):
    face = empty("Face", (0, -1.0, 1.7), root)
    eyes = [build_eye(M, face, f"Eye{s}", x, 250, look.eyes, look.gaze, s) for s, x in (("L", 218), ("R", 294))]
    if look.brows in BROWS:
        for (bx, by), (x1, y1, x2, y2) in zip(((218, 202), (294, 202)), BROWS[look.brows]):
            pts = quad((bx + x1, by + y1), (bx, by + min(y1, y2) - 6), (bx + x2, by + y2))
            parent(face_tube("Brow", pts, 0.042, M["cream"], off=0.04), face)
    if look.blush:
        for x in (190, 322):
            X, Z = face_xz(x, 292)
            p, n = surf(X, Z, 0.012)
            bm = bmesh.new()
            bmesh.ops.create_circle(bm, cap_ends=True, segments=32, radius=1.0)
            o = mesh_obj("Blush", bm, M["blush"])
            o.matrix_world = Matrix.Translation(p) @ basis(n) @ Matrix.Diagonal((0.24, 0.14, 1, 1))
            bpy.context.view_layer.update()
            parent(o, face)
    build_mouth(M, face, look.mouth)
    return face, eyes


def build_mouth(M, face, kind):
    cx, cy = 256, 300
    if kind == "smile":
        parent(face_tube("Mouth", quad((cx - 20, cy - 4), (cx, cy + 16), (cx + 20, cy - 4)), 0.045, M["cream"], off=0.035), face)
    elif kind == "grin":
        top = quad((cx - 26, cy - 8), (cx, cy - 4), (cx + 26, cy - 8), 14)
        right = quad((cx + 26, cy - 8), (cx + 22, cy + 26), (cx, cy + 26), 12)[1:]
        left = quad((cx, cy + 26), (cx - 22, cy + 26), (cx - 26, cy - 8), 12)[1:-1]
        poly = top + right + left
        parent(decal("MouthIn", poly, 0.01, M["mouth"], bulge=-0.02), face)
        tng = quad((cx - 13, cy + 20), (cx, cy + 6), (cx + 13, cy + 20), 10) + quad((cx + 13, cy + 20), (cx, cy + 28), (cx - 13, cy + 20), 10)[1:-1]
        parent(decal("Tongue", tng, 0.02, M["tongue"], bulge=0.012), face)
        parent(face_tube("Lip", poly + [poly[0]], 0.03, M["cream"], off=0.03, taper=False), face)
    elif kind == "tongue":
        parent(face_tube("Mouth", quad((cx - 20, cy - 4), (cx, cy + 14), (cx + 20, cy - 4)), 0.045, M["cream"], off=0.035), face)
        tng = quad((cx + 2, cy + 5), (cx + 4, cy + 30), (cx + 16, cy + 24), 10) + quad((cx + 16, cy + 24), (cx + 22, cy + 18), (cx + 16, cy + 5), 8)[1:-1]
        parent(decal("Tongue", tng, 0.05, M["tongue"], bulge=0.04), face)
    elif kind in ("o", "small"):
        rx, ry, dy = (13, 17, 6) if kind == "o" else (6, 7, 4)
        poly = [(cx + rx * math.cos(a), cy + dy + ry * math.sin(a)) for a in (2 * math.pi * i / 28 for i in range(28))]
        parent(decal("MouthIn", poly, 0.01, M["mouth"], bulge=-0.015), face)
        parent(face_tube("Lip", poly + [poly[0]], 0.03 if kind == "o" else 0.022, M["cream"], off=0.03, taper=False), face)
    elif kind == "flat":
        parent(face_tube("Mouth", [(cx - 16 + i * 32 / 11, cy + 2) for i in range(12)], 0.042, M["cream"], off=0.035), face)
    elif kind == "smirk":
        parent(face_tube("Mouth", quad((cx - 14, cy + 4), (cx + 6, cy + 8), (cx + 22, cy - 8)), 0.045, M["cream"], off=0.035), face)
    elif kind == "wobble":
        pts = []
        for i in range(6):
            a = (cx - 24 + 8 * i, cy + (6 if i % 2 == 0 else -2))
            b = (cx - 24 + 8 * (i + 1), cy + (6 if i % 2 == 1 else -2))
            pts += quad(a, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), b, 4)[:-1]
        parent(face_tube("Mouth", pts, 0.035, M["cream"], off=0.035), face)


def front_y(X, Z, extra):
    r = r_wind(min(max(Z, WIND_Z0), WIND_Z1))
    return -math.sqrt(max(r * r - X * X, 0.0)) - extra


def build_arms(M, root, look: Look):
    front = look.arms in ("think", "hold", "facepalm")
    pivots, hands = [], []
    for side, ((sx, sy), (cx, cy), (hx, hy)) in zip("LR", ARMS.get(look.arms, ARMS["rest"])):
        S, C, H = body_xz(sx, sy), body_xz(cx, cy), body_xz(hx, hy)
        # shoulders sit on the side of the winding
        sY = front_y(S[0] * 0.97, S[1], -0.06) if not front else front_y(S[0] * 0.95, S[1], 0.02)
        if front:
            cY, hY = front_y(C[0] * 0.95, C[1], 0.22), front_y(H[0] * 0.95, H[1], 0.3)
        else:
            cY, hY = -0.35, -0.38
        pts = []
        for t in (i / 23 for i in range(24)):
            x = (1 - t) ** 2 * S[0] + 2 * (1 - t) * t * C[0] + t * t * H[0]
            z = (1 - t) ** 2 * S[1] + 2 * (1 - t) * t * C[1] + t * t * H[1]
            y = (1 - t) ** 2 * sY + 2 * (1 - t) * t * cY + t * t * hY
            pts.append((x, y, z))
        piv = empty(f"Shoulder{side}", (S[0], sY, S[1]), root)
        # the arm is the loose end of the winding: thick where it leaves the spool, slimmer at the wrist
        cu_pts = pts[:-2]
        arm = tube(f"Arm{side}", cu_pts, 0.085, M["arm"], taper=False)
        sp = arm.data.splines[0]
        for i, pt in enumerate(sp.points):
            t = i / (len(sp.points) - 1)
            pt.radius = 1.1 - 0.3 * t
        parent(arm, piv)
        nub = sphere(f"Shoulder{side}Nub", pts[0], (0.11, 0.11, 0.11), M["arm"])
        bpy.context.view_layer.update()
        parent(nub, piv)
        # mitten hand grown from the same thread, with a marigold knot bead at the wrist
        wrist = Vector(cu_pts[-1])
        d = (wrist - Vector(cu_pts[-4])).normalized()
        palm = wrist + d * 0.12
        up = Vector((0, -1, 0)) if abs(d.y) < 0.9 else Vector((0, 0, 1))
        z = d
        x = up.cross(z).normalized()
        y = z.cross(x).normalized()
        R = Matrix((x, y, z)).transposed().to_4x4()
        hand = sphere(f"Hand{side}", (0, 0, 0), (1, 1, 1), M["knot"])
        hand.matrix_world = Matrix.Translation(palm) @ R @ Matrix.Diagonal((0.15, 0.12, 0.16, 1))
        bpy.context.view_layer.update()
        parent(hand, piv)
        # thumb: up for a thumbs-up, otherwise tucked toward the viewer
        if look.arms == "thumbs" and side == "R":
            tp, ts = palm + Vector((0, -0.02, 0.17)), (0.065, 0.065, 0.11)
            tR = Matrix.Identity(4)
        else:
            out = Vector((1 if side == "R" else -1, 0, 0))
            tp = palm + (Vector((0, -0.1, 0)) + out * 0.04 + d * 0.02)
            ts = (0.055, 0.055, 0.08)
            tR = R
        th = sphere(f"Thumb{side}", (0, 0, 0), (1, 1, 1), M["knot"], seg=24, rings=12)
        th.matrix_world = Matrix.Translation(tp) @ tR @ Matrix.Diagonal((*ts, 1))
        bpy.context.view_layer.update()
        parent(th, piv)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.07, minor_radius=0.04, major_segments=32, minor_segments=12)
        bead = bpy.context.active_object
        bead.data.materials.append(M["arm"])
        for poly in bead.data.polygons:
            poly.use_smooth = True
        bead.matrix_world = Matrix.Translation(wrist + d * 0.02) @ R
        bpy.context.view_layer.update()
        parent(bead, piv)
        pivots.append(piv)
        hands.append(Vector(palm))
    return pivots, hands


def build_extras(M, root, look: Look, hands):
    ex = empty("Extras", (0, 0, 0), root)
    rnd = random.Random(3)

    def keep(o):
        bpy.context.view_layer.update()
        parent(o, ex)
        return o

    def front(x, y, depth=-0.7):
        X, Z = body_xz(x, y)
        return Vector((X, depth, Z))

    face_m = lambda x, y, off: (lambda p_n: Matrix.Translation(p_n[0]) @ basis(p_n[1]))(surf(*face_xz(x, y), off))
    for e in look.extras:
        if e == "sparkle":
            for x, y, s in ((96, 150, 16), (420, 130, 20), (440, 330, 12), (78, 300, 10)):
                keep(pillow("Sparkle", sparkle_pts(s / 100 * 1.4), M["spark"], 0.04, Matrix.Translation(front(x, y)) @ Matrix.Rotation(math.pi / 2, 4, "X")))
        elif e == "confetti":
            pts = [(70, 90), (120, 50), (180, 70), (330, 56), (390, 84), (450, 120), (60, 210), (456, 230), (96, 380), (430, 400), (250, 30), (30, 300), (480, 330)]
            for i, (x, y) in enumerate(pts):
                mat = M["confetti"][i % 5]
                p = front(x, y, rnd.uniform(-1.0, 0.3))
                if i % 2:
                    bm = bmesh.new()
                    bmesh.ops.create_cube(bm, size=1.0)
                    o = mesh_obj("Conf", bm, mat, smooth=False)
                    o.scale = (0.16, 0.08, 0.02)
                else:
                    o = sphere("Conf", (0, 0, 0), (0.06, 0.06, 0.015), mat, seg=20, rings=10)
                o.location = p
                o.rotation_euler = (rnd.uniform(0, 6.28), rnd.uniform(0, 6.28), rnd.uniform(0, 6.28))
                bv = o.modifiers.new("b", "BEVEL")
                bv.width, bv.segments = 0.01, 2
                keep(o)
        elif e == "shades":
            lens = [(x / 100, -y / 100) for x, y in ([(-31, -9), (31, -9), (31, 9)] + quad((31, 9), (31, 31), (0, 31), 8)[1:] + quad((0, 31), (-31, 31), (-31, 9), 8)[1:-1])]
            for x in (217, 295):
                keep(shape_obj("Lens", [(a * 1.18, b * 1.18) for a, b in lens], M["lens"], 0.03, 0.02, face_m(x, 244, 0.16)))
            pts = [surf(*face_xz(x, 232), 0.19)[0] for x in range(178, 336, 8)]
            keep(tube("ShadesBar", pts, 0.035, M["lens"], taper=False))
        elif e == "specs":
            for x in (218, 294):
                bpy.ops.mesh.primitive_torus_add(major_radius=0.36, minor_radius=0.032, major_segments=64, minor_segments=12)
                t = bpy.context.active_object
                t.data.materials.append(M["gold"])
                for p in t.data.polygons:
                    p.use_smooth = True
                t.matrix_world = face_m(x, 250, 0.17)
                bpy.context.collection.objects.unlink(t) if t.name in bpy.context.collection.objects else None
                if t.name not in COLL.objects:
                    COLL.objects.link(t)
                keep(t)
                bm = bmesh.new()
                bmesh.ops.create_circle(bm, cap_ends=True, segments=48, radius=0.35)
                g = mesh_obj("SpecGlass", bm, M["glasslens"])
                g.matrix_world = face_m(x, 250, 0.165)
                keep(g)
            keep(tube("Bridge", [surf(*face_xz(x, 244 - 5 * math.sin(math.pi * (x - 249) / 14)), 0.2)[0] for x in range(249, 264)], 0.028, M["gold"], taper=False))
            for x0, x1 in ((187, 160), (325, 352)):
                a = surf(*face_xz(x0, 246), 0.17)[0]
                b = Vector((a.x + (x1 - x0) / 100 * 0.6, a.y + 0.6, a.z + 0.05))
                keep(tube("Temple", [a.lerp(b, t / 7) for t in range(8)], 0.026, M["gold"], taper=False))
        elif e == "question":
            keep(text_obj("Q", "?", 0.95, M["gold"], front(392, 150, -0.6), rot_y=math.radians(-12)))
        elif e == "rupee":
            for x, y, s in ((410, 130, 46), (452, 80, 34), (370, 74, 28)):
                keep(text_obj("Rs", "₹", s / 100 * 1.4, M["red"], front(x, y, -0.6), font="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", extrude=0.07, bevel=0.0, rot_y=math.radians(rnd.uniform(-15, 15))))
        elif e == "zzz":
            for i, (x, y, s) in enumerate(((366, 150, 26), (402, 112, 34), (446, 66, 44))):
                keep(text_obj("Z", "z", s / 100 * 1.5, M["zz"], front(x, y, -0.4), rot_y=math.radians(-10 + 8 * i)))
        elif e == "check":
            c = front(420, 140, -0.5)
            bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.42, depth=0.12, location=c, rotation=(math.pi / 2, 0, 0))
            o = bpy.context.active_object
            o.data.materials.append(M["green"])
            bv = o.modifiers.new("b", "BEVEL")
            bv.width, bv.segments = 0.05, 4
            for p in o.data.polygons:
                p.use_smooth = True
            o.modifiers.new("w", "WEIGHTED_NORMAL")
            keep(o)
            pts = [(c.x - 0.18, c.y - 0.09, c.z), (c.x - 0.05, c.y - 0.09, c.z - 0.13), (c.x + 0.2, c.y - 0.09, c.z + 0.14)]
            dense = []
            for a, b in zip(pts, pts[1:]):
                dense += [Vector(a).lerp(Vector(b), t / 8) for t in range(8)]
            dense.append(Vector(pts[-1]))
            keep(tube("Tick", dense, 0.05, M["white"], taper=False))
        elif e == "heart-pop":
            for x, y, s in ((400, 150, 28), (444, 96, 20), (106, 140, 18)):
                keep(pillow("Heart", heart_pts(s / 100 * 1.3), M["coral"], 0.08, Matrix.Translation(front(x, y, -0.5)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Rotation(math.radians(rnd.uniform(-20, 20)), 4, "Z")))
        elif e == "sweat":
            p = front(372, 180, -0.0)
            p.y = front_y(p.x * 0.9, p.z, 0.12) if abs(p.x) < 1.0 else -0.6
            bm = bmesh.new()
            bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=1.0)
            for v in bm.verts:
                if v.co.z > 0:
                    k = (1 - v.co.z) ** 1.3
                    v.co.x *= k
                    v.co.y *= k
                    v.co.z *= 1.6
            o = mesh_obj("Sweat", bm, M["drop"])
            o.location, o.scale = p, (0.13, 0.13, 0.13)
            keep(o)
        elif e == "file":
            c = Vector((0.0, front_y(0, 0.83, 0.32), 0.83))
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0)
            o = mesh_obj("File", bm, M["paper"], smooth=False)
            o.scale = (1.2, 0.05, 0.84)
            bv = o.modifiers.new("b", "BEVEL")
            bv.width, bv.segments = 0.04, 3
            o.matrix_world = Matrix.Translation(c) @ Matrix.Rotation(math.radians(-6), 4, "Y") @ Matrix.Diagonal((1.2, 0.05, 0.84, 1))
            keep(o)
            R = Matrix.Translation(c) @ Matrix.Rotation(math.radians(-6), 4, "Y")
            for dz, w in ((0.2, 0.7), (0.04, 0.54), (-0.12, 0.62)):
                keep(tube("Line", [(R @ Vector((-0.4 + w * t / 9, -0.045, dz)))[:] for t in range(10)], 0.022, M["inkline"], taper=False))
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.1, depth=0.04, location=R @ Vector((0.38, -0.05, -0.2)), rotation=(math.pi / 2, 0, 0))
            s = bpy.context.active_object
            s.data.materials.append(M["red"])
            keep(s)
    # objects created through bpy.ops land in the scene collection; move them
    for o in list(bpy.context.scene.collection.objects):
        bpy.context.scene.collection.objects.unlink(o)
        if o.name not in COLL.objects:
            COLL.objects.link(o)
    return ex


def build_character(look: Look):
    global COLL
    M = build_materials()
    root = empty("Dhaagu", (0, 0, 0))
    body = empty("Body", (0, 0, 0), root)  # bob / squash happen here
    build_spool(M, body)
    knot = build_marigold(M, body)
    face, eyes = build_face(M, body, look)
    pivots, hands = build_arms(M, body, look)
    build_extras(M, body, look, hands)
    # pose: tilt about the feet, squash
    root.rotation_euler = (0, math.radians(look.tilt), 0)
    sy = look.squash
    root.scale = (1 / sy**0.5, 1 / sy**0.5, sy)
    return dict(root=root, body=body, knot=knot, face=face, eyes=eyes, arms=pivots)


# ---------------------------------------------------------------- light, camera, render
def setup_scene(size, samples, transparent=True):
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    scn.cycles.device = "CPU"
    scn.cycles.samples = samples
    scn.cycles.use_adaptive_sampling = True
    scn.cycles.use_denoising = True
    try:
        scn.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scn.cycles.max_bounces = 8
    scn.cycles.transparent_max_bounces = 12
    scn.render.resolution_x = scn.render.resolution_y = size
    scn.render.film_transparent = transparent
    scn.render.image_settings.file_format = "PNG"
    scn.render.image_settings.color_mode = "RGBA"
    scn.view_settings.view_transform = "AgX"
    for look in ("AgX - Punchy", "AgX - Medium High Contrast"):
        try:
            scn.view_settings.look = look
            break
        except Exception:
            pass
    # world: soft warm-neutral studio
    w = bpy.data.worlds.new("Studio")
    scn.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.62, 0.6, 0.58, 1)
    bg.inputs[1].default_value = 0.3

    def area(name, loc, size, power, color, target=(0, 0, 1.8)):
        L = bpy.data.lights.new(name, "AREA")
        L.shape = "DISK"
        L.size = size
        L.energy = power
        L.color = color
        o = link(bpy.data.objects.new(name, L))
        o.location = loc
        d = Vector(target) - Vector(loc)
        o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        return o

    area("Key", (-4.2, -6.2, 6.0), 4.5, 1300, (1.0, 0.92, 0.82))
    area("Fill", (6.0, -5.0, 2.4), 6.0, 300, (0.78, 0.86, 1.0))
    area("RimL", (-3.6, 4.2, 4.6), 1.6, 2200, (1.0, 0.9, 0.75))
    area("RimR", (4.0, 3.6, 3.2), 1.6, 1800, (0.75, 0.85, 1.0))
    area("Top", (0, 0.5, 8.0), 3.0, 700, (1.0, 0.97, 0.92), target=(0, 0, 3.4))
    # contact shadow on a transparent floor
    # a soft painted contact shadow (a real shadow catcher spreads a grey band across the whole frame)
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=64, radius=1.0)
    sm = bpy.data.materials.new("ContactShadow")
    sm.use_nodes = True
    nt = sm.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs[0].default_value = lin(INK_DEEP)
    em.inputs[1].default_value = 0.0
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    gr = nt.nodes.new("ShaderNodeTexGradient")
    gr.gradient_type = "SPHERICAL"
    nt.links.new(tc.outputs["Object"], gr.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "EASE"
    ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (0.7, 0.7, 0.7, 1)
    nt.links.new(gr.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    sm.blend_method = "BLEND"
    me = bpy.data.meshes.new("Shadow")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(sm)
    fl = link(bpy.data.objects.new("Shadow", me))
    fl.location = (0.05, 0.1, 0.002)
    fl.scale = (1.75, 1.0, 1)
    fl.visible_shadow = False
    fl.visible_diffuse = False
    fl.visible_glossy = False
    # camera: 85 mm, framing the same 512 px square as the vector art (5.12 units wide)
    cam = bpy.data.cameras.new("Cam")
    cam.lens = 85
    cam.sensor_width = 36
    co = link(bpy.data.objects.new("Cam", cam))
    co.location = (0, -12.2, 2.6)
    d = Vector((0, 0, 1.98)) - co.location
    co.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    scn.camera = co
    return scn


# ---------------------------------------------------------------- animation (seamless loops)
def key_loop(obj, path, idx, frames_vals, n):
    for f, v in frames_vals:
        getattr(obj, path)[idx] = v
        obj.keyframe_insert(path, index=idx, frame=1 + round(f * n))
    fc = obj.animation_data.action.fcurves.find(path, index=idx)
    for kp in fc.keyframe_points:
        kp.interpolation = "BEZIER"
        kp.easing = "AUTO"


def animate(rig, moves, n=48):
    scn = bpy.context.scene
    scn.frame_start, scn.frame_end = 1, n
    scn.render.fps = 24
    body, knot = rig["body"], rig["knot"]
    if "cheer" in moves:
        key_loop(body, "location", 2, [(0, 0), (0.35, 0.5), (0.7, 0), (1, 0)], n)
        key_loop(body, "scale", 2, [(0, 0.95), (0.3, 1.05), (0.68, 0.92), (0.8, 1.02), (1, 0.95)], n)
        key_loop(body, "scale", 0, [(0, 1.03), (0.3, 0.97), (0.68, 1.05), (0.8, 0.99), (1, 1.03)], n)
        key_loop(body, "scale", 1, [(0, 1.03), (0.3, 0.97), (0.68, 1.05), (0.8, 0.99), (1, 1.03)], n)
        for piv, s in zip(rig["arms"], (-1, 1)):
            key_loop(piv, "rotation_euler", 1, [(0, 0), (0.25, s * math.radians(14)), (0.5, 0), (0.75, s * math.radians(14)), (1, 0)], n)
    else:
        key_loop(body, "location", 2, [(0, 0), (0.45, 0.1), (1, 0)], n)
        key_loop(body, "scale", 2, [(0, 1), (0.45, 1.02), (0.9, 0.975), (1, 1)], n)
        key_loop(body, "scale", 0, [(0, 1), (0.45, 0.99), (0.9, 1.015), (1, 1)], n)
    key_loop(knot, "rotation_euler", 1, [(0, math.radians(-5)), (0.5, math.radians(5)), (1, math.radians(-5))], n)
    if "wave" in moves:
        piv = rig["arms"][1]
        key_loop(piv, "rotation_euler", 1, [(0, 0), (0.12, math.radians(16)), (0.25, math.radians(-12)), (0.38, math.radians(16)), (0.5, math.radians(-8)), (0.62, 0), (1, 0)], n)
    if "point" in moves:
        piv = rig["arms"][1]
        key_loop(piv, "rotation_euler", 1, [(0, 0), (0.5, math.radians(8)), (1, 0)], n)
    if "think" in moves:
        key_loop(rig["face"], "location", 0, [(0, 0), (0.4, 0), (0.5, 0.06), (0.85, 0.06), (1, 0)], n)
    if "sleep" in moves:
        key_loop(body, "scale", 2, [(0, 1), (0.5, 1.035), (1, 1)], n)
    # blink once per loop (not for closed / arc eyes)
    for e in rig["eyes"]:
        key_loop(e, "scale", 1, [(0, 1), (0.7, 1), (0.74, 0.08), (0.78, 1), (1, 1)], n)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--look", default="hello")
    ap.add_argument("--out", default="/tmp/dhaagu.png")
    ap.add_argument("--size", type=int, default=1024)
    ap.add_argument("--samples", type=int, default=160)
    ap.add_argument("--anim", default="")
    ap.add_argument("--frames", type=int, default=48)
    ap.add_argument("--save-blend", default="")
    ap.add_argument("--mouth", default="", help="override the Look's mouth (reels: talking frames)")
    ap.add_argument("--eyes", default="", help="override the Look's eyes (reels: blink frames)")
    a = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global COLL
    COLL = bpy.context.scene.collection
    import copy

    look = copy.deepcopy(next(l for l in LOOKS if l.name == a.look))
    if a.mouth:
        look.mouth = a.mouth
    if a.eyes:
        look.eyes = a.eyes
    scn = setup_scene(a.size, a.samples)
    rig = build_character(look)
    if a.save_blend:
        bpy.ops.wm.save_as_mainfile(filepath=a.save_blend)
    if a.anim:
        animate(rig, a.anim.split(","), a.frames)
        scn.render.filepath = a.out
        bpy.ops.render.render(animation=True)
    else:
        scn.render.filepath = a.out
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
