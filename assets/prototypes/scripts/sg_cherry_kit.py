# Starfall Lantern Garden: cherry trees + shoreline vegetation kit.
# Run inside Blender (exec this file). Builds, in a fresh scene "SG_CherryKit":
#   Cherry_Hero_Wood / Cherry_Hero_Blossom   one prominent foreground tree (~7 m)
#   Cherry_Small_Wood / Cherry_Small_Blossom a smaller tree (~4.5 m), used twice
#   Kit_GrassTuft, Kit_Reeds, Kit_Iris        shoreline plants (instanced on the web)
# Every object has its origin at its base (z = 0). Vertex colours carry the
# colour variation (bark, pale-to-deep pink petals, grass tips); the web page
# supplies the materials. Deterministic (seeded): re-running gives the same kit.
# Saved to assets/prototypes/sg_cherry_vegetation_kit.blend and exported to
# public/models/garden/cherry_kit.glb by the export step (see the bottom).
import bpy, bmesh, math, random
from mathutils import Vector

TAU = math.tau


def new_scene():
    sc = bpy.data.scenes.get("SG_CherryKit") or bpy.data.scenes.new("SG_CherryKit")
    bpy.context.window.scene = sc
    for o in list(sc.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    return sc


def color_layer(bm):
    return bm.loops.layers.color.get("Col") or bm.loops.layers.color.new("Col")


def to_object(sc, name, bm):
    me = bpy.data.meshes.get(name)
    if me:
        bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.validate()
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    return ob


# ---------------------------------------------------------------- branches
def tube(bm, col, path, radii, ring, rgb_base, rgb_tip):
    """Tapered tube along a polyline, parallel-transported frame, closed tip."""
    n = len(path)
    prev = None
    u = None
    for i, p in enumerate(path):
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        if u is None:
            a = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            u = t.cross(a).normalized()
        u = (u - t * u.dot(t)).normalized()
        v = t.cross(u)
        rv = [bm.verts.new(p + (u * math.cos(k * TAU / ring) + v * math.sin(k * TAU / ring)) * radii[i]) for k in range(ring)]
        if prev:
            f = i / (n - 1)
            c = tuple(rgb_base[j] + (rgb_tip[j] - rgb_base[j]) * f for j in range(3)) + (1.0,)
            for k in range(ring):
                face = bm.faces.new((prev[k], prev[(k + 1) % ring], rv[(k + 1) % ring], rv[k]))
                for l in face.loops:
                    l[col] = c
        prev = rv
    tip = bm.verts.new(path[-1] + (path[-1] - path[-2]).normalized() * radii[-1])
    for k in range(ring):
        face = bm.faces.new((prev[k], prev[(k + 1) % ring], tip))
        for l in face.loops:
            l[col] = tuple(rgb_tip) + (1.0,)


def grow_tree(rng, P):
    """Returns ([(path, radii, depth)], blossom_spots[(pos, size)])."""
    branches, spots = [], []

    def grow(start, d, length, radius, depth):
        segs = max(3, int(length / P["seg"]))
        path, radii = [start.copy()], [radius * (1.35 if depth == P["depth"] else 1.0)]
        p, d = start.copy(), d.copy()
        for s in range(segs):
            d = (d + Vector((rng.gauss(0, P["wobble"]), rng.gauss(0, P["wobble"]), rng.gauss(0, P["wobble"] * 0.5)))
                 + Vector((0, 0, P["lift"][depth]))).normalized()
            p = p + d * (length / segs)
            path.append(p.copy())
            radii.append(max(0.012, radius * (1.0 - 0.5 * (s + 1) / segs)))
        branches.append((path, radii, depth))
        if depth <= 1:  # blossom along the outer two levels, denser at the tips
            for k in range(1, len(path)):
                if depth == 0 or rng.random() < P["inner"]:
                    spots.append((path[k], P["cluster"] * (1.0 if depth == 0 else 0.8) * rng.uniform(0.75, 1.2)))
        if depth == 0:
            return
        kids = P["kids"][depth]
        for c in range(kids):
            k = int(len(path) * rng.uniform(0.45, 0.95))
            k = min(k, len(path) - 1)
            base = path[k]
            az = math.atan2(d.y, d.x) + (c - (kids - 1) / 2) * P["spread"] + rng.gauss(0, 0.35)
            out = Vector((math.cos(az), math.sin(az), 0))
            nd = (d * P["follow"] + out * (1 - P["follow"]) + Vector((0, 0, P["up"][depth]))).normalized()
            if depth == P["depth"] and c == kids // 2:  # a leader carries the crown upward
                nd = (d + out * 0.25 + Vector((0, 0, 0.7))).normalized()
            lo, hi = P["len"].get(depth, (0.62, 0.78))
            grow(base, nd, length * rng.uniform(lo, hi), radii[k] * 0.62, depth - 1)

    trunk_d = Vector((P["lean"][0], P["lean"][1], 1)).normalized()
    grow(Vector((0, 0, -0.15)), trunk_d, P["trunk"], P["radius"], P["depth"])
    return branches, spots


def sakura_image(size=128):
    """A sakura flower painted procedurally: five rounded petals, each with a small
    notch at the tip, pale pink fading to white, a deeper pink heart. RGBA."""
    import numpy as np
    img = bpy.data.images.get("SG_Sakura")
    if img:
        bpy.data.images.remove(img)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    x = (x + 0.5) / size * 2 - 1
    y = (y + 0.5) / size * 2 - 1
    r = np.sqrt(x * x + y * y)
    th = np.arctan2(y, x) + np.pi / 2
    seg = 2 * np.pi / 5
    p = ((th % seg) - seg / 2) / (seg / 2)                 # -1..1 across one petal
    petal = 0.93 * np.cos(p * np.pi / 2) ** 0.45            # rounded petal outline
    petal *= 1 - 0.16 * np.exp(-(p / 0.13) ** 2)            # the notch at the tip
    edge = np.clip((petal - r) * size * 0.5, 0, 1)          # 1 px soft edge
    heart = np.exp(-(r / 0.28) ** 2)
    vein = 0.06 * np.exp(-(p / 0.05) ** 2) * (r < petal * 0.8)
    rr = 1.0 - 0.05 * heart
    gg = 0.90 - 0.42 * heart - vein
    bb = 0.94 - 0.25 * heart - vein * 0.5
    stamen = np.exp(-((r - 0.2) / 0.035) ** 2) * (np.abs(np.sin(th * 6)) > 0.7)
    rr, gg, bb = rr * (1 - stamen) + 0.95 * stamen, gg * (1 - stamen) + 0.72 * stamen, bb * (1 - stamen) + 0.55 * stamen
    rgba = np.stack([rr, gg, bb, edge], -1).astype(np.float32)
    img = bpy.data.images.new("SG_Sakura", size, size, alpha=True)
    img.pixels.foreach_set(rgba.ravel())
    img.file_format = 'PNG'
    img.pack()
    return img


def flower(bm, col, uv, centre, normal, r, rng, tint):
    """One flower = one textured quad (the sakura image), facing roughly outward."""
    a = Vector((0, 0, 1)) if abs(normal.z) < 0.9 else Vector((1, 0, 0))
    u = normal.cross(a).normalized()
    v = normal.cross(u)
    spin = rng.uniform(0, TAU)
    cu, sv = math.cos(spin), math.sin(spin)
    u, v = u * cu + v * sv, v * cu - u * sv
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    vs = [bm.verts.new(centre + (u * cx + v * cy) * r) for cx, cy in corners]
    face = bm.faces.new(vs)
    for l, (cx, cy) in zip(face.loops, corners):
        l[col] = tint
        l[uv].uv = ((cx + 1) / 2, (cy + 1) / 2)


def build_tree(sc, prefix, seed, P):
    rng = random.Random(seed)
    branches, spots = grow_tree(rng, P)
    bm = bmesh.new()
    col = color_layer(bm)
    for path, radii, depth in branches:
        ring = 8 if depth >= P["depth"] - 1 else (6 if depth >= 2 else 4)
        tube(bm, col, path, radii, ring, (0.055, 0.042, 0.038), (0.09, 0.07, 0.062))
    wood = to_object(sc, prefix + "_Wood", bm)

    bm = bmesh.new()
    col = color_layer(bm)
    uv = bm.loops.layers.uv.new("UVMap")
    pinks = [(0.98, 0.80, 0.87), (0.99, 0.86, 0.91), (0.95, 0.70, 0.80), (1.0, 0.93, 0.95)]
    n = 0
    for pos, size in spots:
        count = int(P["per_cluster"] * rng.uniform(0.7, 1.2))
        for _ in range(count):
            off = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.7)))
            off = off.normalized() * size * (rng.random() ** 0.5)
            centre = pos + off + Vector((0, 0, size * 0.25))
            nrm = (off.normalized() * 0.6 + Vector((0, 0, 0.8)) + Vector((rng.gauss(0, 0.4), rng.gauss(0, 0.4), 0))).normalized()
            t = pinks[rng.randrange(len(pinks))]
            flower(bm, col, uv, centre, nrm, P["flower"] * rng.uniform(0.8, 1.2), rng, (*t, 1.0))
            n += 1
    blossom = to_object(sc, prefix + "_Blossom", bm)
    return wood, blossom, n


# A Japanese cherry: a short leaning trunk that splits low into long, nearly
# horizontal limbs; layered blossom clouds at the outer twigs, with the dark
# branching showing between them.
HERO = dict(depth=4, trunk=1.7, radius=0.22, seg=0.3, wobble=0.15, lean=(0.3, 0.05),
            lift={4: 0.06, 3: 0.0, 2: -0.025, 1: -0.05, 0: -0.07},
            up={4: 0.45, 3: 0.22, 2: 0.1, 1: 0.05},  # by the parent's depth
            len={4: (0.95, 1.1), 3: (0.62, 0.76)},
            kids={4: 3, 3: 3, 2: 3, 1: 3}, spread=1.3, follow=0.3, inner=0.3,
            cluster=0.42, per_cluster=16, flower=0.085)
SMALL = dict(HERO, depth=3, trunk=1.3, radius=0.16, seg=0.28, lean=(0.12, -0.06), len={3: (0.95, 1.1)},
             kids={3: 3, 2: 3, 1: 3}, cluster=0.36, per_cluster=14, flower=0.08,
             up={3: 0.3, 2: 0.15, 1: 0.05})


# ------------------------------------------------------------- vegetation
def blade(bm, col, base, az, height, width, bend, c0, c1, segs=3):
    """A curved, tapering grass / iris blade (a strip, double-sided on the web)."""
    d = Vector((math.cos(az), math.sin(az), 0))
    side = Vector((-d.y, d.x, 0))
    prev = None
    for s in range(segs + 1):
        f = s / segs
        p = base + Vector((0, 0, height * f)) + d * (bend * height * f * f)
        w = width * (1 - f) + 0.002
        pair = (bm.verts.new(p - side * w), bm.verts.new(p + side * w))
        if prev:
            face = bm.faces.new((prev[0], prev[1], pair[1], pair[0]))
            for l in face.loops:
                ff = (l.vert.co.z - base.z) / max(height, 1e-4)
                l[col] = tuple(c0[j] + (c1[j] - c0[j]) * ff for j in range(3)) + (1.0,)
        prev = pair


def grass_tuft(sc, rng):
    bm = bmesh.new(); col = color_layer(bm)
    for i in range(14):
        az = rng.uniform(0, TAU)
        base = Vector((rng.gauss(0, 0.06), rng.gauss(0, 0.06), 0))
        blade(bm, col, base, az, rng.uniform(0.22, 0.48), rng.uniform(0.012, 0.02), rng.uniform(0.25, 0.6),
              (0.05, 0.09, 0.07), (0.30, 0.42, 0.30))
    return to_object(sc, "Kit_GrassTuft", bm)


def reeds(sc, rng):
    bm = bmesh.new(); col = color_layer(bm)
    for i in range(11):
        az = rng.uniform(0, TAU)
        base = Vector((rng.gauss(0, 0.1), rng.gauss(0, 0.1), 0))
        blade(bm, col, base, az, rng.uniform(1.0, 1.7), rng.uniform(0.012, 0.018), rng.uniform(0.05, 0.18),
              (0.06, 0.1, 0.08), (0.36, 0.44, 0.32), segs=4)
    for i in range(3):  # cattail heads on thin stems
        x, y = rng.gauss(0, 0.08), rng.gauss(0, 0.08)
        h = rng.uniform(1.25, 1.65)
        tube(bm, col, [Vector((x, y, 0)), Vector((x + 0.02, y, h * 0.5)), Vector((x + 0.04, y, h))],
             [0.008, 0.007, 0.006], 4, (0.1, 0.14, 0.1), (0.3, 0.36, 0.26))
        tube(bm, col, [Vector((x + 0.04, y, h - 0.02)), Vector((x + 0.045, y, h + 0.1)), Vector((x + 0.05, y, h + 0.2))],
             [0.028, 0.03, 0.022], 6, (0.22, 0.13, 0.08), (0.26, 0.16, 0.1))
    return to_object(sc, "Kit_Reeds", bm)


def iris(sc, rng):
    """Japanese iris (hanashobu): sword leaves and one or two violet flowers."""
    bm = bmesh.new(); col = color_layer(bm)
    for i in range(9):
        az = rng.uniform(0, TAU)
        blade(bm, col, Vector((rng.gauss(0, 0.05), rng.gauss(0, 0.05), 0)), az, rng.uniform(0.45, 0.8),
              rng.uniform(0.02, 0.03), rng.uniform(0.05, 0.25), (0.05, 0.1, 0.07), (0.28, 0.42, 0.3), segs=3)
    for i in range(2):
        x, y = rng.gauss(0, 0.06), rng.gauss(0, 0.06)
        h = rng.uniform(0.7, 0.9)
        tube(bm, col, [Vector((x, y, 0)), Vector((x, y, h * 0.5)), Vector((x, y, h))], [0.007, 0.006, 0.005], 4,
             (0.08, 0.14, 0.09), (0.2, 0.3, 0.2))
        for k in range(3):  # three falls drooping outward
            az = k * TAU / 3 + rng.uniform(0, 0.5)
            d = Vector((math.cos(az), math.sin(az), 0))
            s = Vector((-d.y, d.x, 0))
            top = Vector((x, y, h))
            a, b = top + s * 0.03, top - s * 0.03
            tip = top + d * 0.11 + Vector((0, 0, -0.04))
            face = bm.faces.new((bm.verts.new(a), bm.verts.new(tip), bm.verts.new(b), bm.verts.new(top + Vector((0, 0, 0.05)))))
            for l in face.loops:
                l[col] = (0.36, 0.22, 0.62, 1.0) if l.vert.co.z < h + 0.01 else (0.55, 0.42, 0.8, 1.0)
    return to_object(sc, "Kit_Iris", bm)


def material(name, rough, image=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    for n in [n for n in nt.nodes if n.type in ("VERTEX_COLOR", "TEX_IMAGE", "MIX")]:
        nt.nodes.remove(n)
    vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Col"
    bsdf.inputs["Roughness"].default_value = rough
    if image is None:
        nt.links.new(vc.outputs[0], bsdf.inputs["Base Color"])
    else:
        tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = image; tex.interpolation = 'Linear'
        mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0
        nt.links.new(tex.outputs["Color"], mix.inputs[6]); nt.links.new(vc.outputs[0], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        try:
            m.surface_render_method = 'DITHERED'
        except Exception:
            pass
    return m


def assign_materials(sc):
    img = sakura_image()
    bark, bloom, plant = material("SG_CherryBark", 0.9), material("SG_Blossom", 0.6, img), material("SG_Plant", 0.7)
    for o in sc.objects:
        if o.type == 'MESH':
            o.data.materials.clear()
            o.data.materials.append(bloom if "Blossom" in o.name else bark if "Wood" in o.name else plant)


def build_all():
    sc = new_scene()
    w, b, n1 = build_tree(sc, "Cherry_Hero", 0x5A4B, HERO)
    w2, b2, n2 = build_tree(sc, "Cherry_Small", 0x51DE, SMALL)
    w2.location.x = b2.location.x = 9
    rng = random.Random(0x6A55)
    g = grass_tuft(sc, rng); g.location = (-4, -3, 0)
    r = reeds(sc, rng); r.location = (-3, -3, 0)
    i = iris(sc, rng); i.location = (-2, -3, 0)
    assign_materials(sc)
    stats = {o.name: len(o.data.polygons) for o in sc.objects}
    return sc, stats, (n1, n2)


def export_kit(sc, glb):
    """Per-vertex colours (no split vertices), no normals (three.js computes
    them), one colour set, meshopt-compressed: ~200 KB."""
    for o in sc.objects:
        if o.type != 'MESH':
            continue
        a = o.data.color_attributes.get("Col")
        if a and a.domain != 'POINT':
            bpy.context.view_layer.objects.active = o
            o.data.color_attributes.active_color = a
            bpy.ops.geometry.color_attribute_convert(domain='POINT', data_type='BYTE_COLOR')
        o.location = (0, 0, 0)
    bpy.ops.object.select_all(action='DESELECT')
    for o in sc.objects:
        if o.type == 'MESH':
            o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
        export_normals=False, export_texcoords=True, export_materials='EXPORT', export_image_format='AUTO',
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=False,
        export_meshopt_compression_enable=True)


if __name__ == "__main__" or True:
    _sc, _stats, _flowers = build_all()
    print("faces", _stats, "flowers", _flowers)
    # To publish: export_kit(_sc, ".../public/models/garden/cherry_kit.glb")
