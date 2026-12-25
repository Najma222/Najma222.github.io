# Starfall Lantern Garden: cherry + vegetation kit v2 (final).
# Run inside Blender: it first runs sg_cherry_kit.py (same folder) for the shared
# helpers (tube, flower, blade, materials, sakura image), then builds, in a fresh
# scene "SG_CherryKit_v2":
#   Cherry_Hero_{Wood,Canopy,Blossom}    the hero tree: leaning trunk, broad spreading
#                                        crown, two long limbs reaching out over water
#   Cherry_Medium_{Wood,Canopy,Blossom}  a medium tree (island, by the pavilion)
#   Cherry_Small_{Wood,Canopy,Blossom}   a small tree (far banks), used twice
#   Kit_GrassTuft, Kit_GrassTall, Kit_Reeds, Kit_Iris, Kit_Shrub, Kit_Groundcover
# Canopy = soft, lumpy blossom masses (deeper pink underneath, pale on top) that the
# textured sakura quads sit on: the crown reads as organic clouds of blossom with
# dark branches between them, not as scattered pink specks.
# Saved to assets/prototypes/sg_cherry_vegetation_kit_v2.blend, exported to
# public/models/garden/cherry_kit_v2.glb (export_kit, meshopt). Deterministic.
import bpy, bmesh, math, random, os
from mathutils import Vector, noise

V1 = globals().get("SG_V1_PATH") or os.path.join(os.path.dirname(__file__) if "__file__" in globals() else "", "sg_cherry_kit.py")
_ns = {"__name__": "sg_cherry_kit_lib"}
_src = open(V1, encoding="utf-8").read().replace('if __name__ == "__main__" or True:', "if False:")
exec(compile(_src, V1, "exec"), _ns)
tube, flower, blade, color_layer, to_object = _ns["tube"], _ns["flower"], _ns["blade"], _ns["color_layer"], _ns["to_object"]
material, sakura_image = _ns["material"], _ns["sakura_image"]
grass_tuft, reeds, iris = _ns["grass_tuft"], _ns["reeds"], _ns["iris"]
HERO1, SMALL1 = _ns["HERO"], _ns["SMALL"]
TAU = math.tau


def new_scene():
    sc = bpy.data.scenes.get("SG_CherryKit_v2") or bpy.data.scenes.new("SG_CherryKit_v2")
    if bpy.context.window:  # (none when run headless: blender -b)
        bpy.context.window.scene = sc
    for o in list(sc.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    return sc


def grow_tree(rng, P):
    """v1's growth + optional long reaching limbs (P['reach'])."""
    branches, spots = [], []

    def grow(start, d, length, radius, depth, lift_bias=0.0):
        segs = max(3, int(length / P["seg"]))
        path, radii = [start.copy()], [radius * (1.35 if depth == P["depth"] else 1.0)]
        p, d = start.copy(), d.copy()
        for s in range(segs):
            d = (d + Vector((rng.gauss(0, P["wobble"]), rng.gauss(0, P["wobble"]), rng.gauss(0, P["wobble"] * 0.5)))
                 + Vector((0, 0, P["lift"][depth] + lift_bias))).normalized()
            p = p + d * (length / segs)
            path.append(p.copy())
            radii.append(max(0.012, radius * (1.0 - 0.5 * (s + 1) / segs)))
        branches.append((path, radii, depth))
        if depth <= 1:
            for k in range(1, len(path)):
                if depth == 0 or rng.random() < P["inner"]:
                    spots.append((path[k], P["cluster"] * (1.0 if depth == 0 else 0.8) * rng.uniform(0.75, 1.2)))
        if depth == 0:
            return path, radii
        kids = P["kids"][depth]
        for c in range(kids):
            k = min(int(len(path) * rng.uniform(0.45, 0.95)), len(path) - 1)
            base = path[k]
            az = math.atan2(d.y, d.x) + (c - (kids - 1) / 2) * P["spread"] + rng.gauss(0, 0.35)
            out = Vector((math.cos(az), math.sin(az), 0))
            nd = (d * P["follow"] + out * (1 - P["follow"]) + Vector((0, 0, P["up"][depth]))).normalized()
            if depth == P["depth"] and c == kids // 2:
                nd = (d + out * 0.25 + Vector((0, 0, 0.7))).normalized()
            lo, hi = P["len"].get(depth, (0.62, 0.78))
            grow(base, nd, length * rng.uniform(lo, hi), radii[k] * 0.62, depth - 1)
        return path, radii

    trunk_d = Vector((P["lean"][0], P["lean"][1], 1)).normalized()
    tpath, tradii = grow(Vector((0, 0, -0.15)), trunk_d, P["trunk"], P["radius"], P["depth"])
    for frac, az, length, elev, droop in P.get("reach", []):
        k = min(int(len(tpath) * frac), len(tpath) - 1)
        d = Vector((math.cos(az), math.sin(az), elev)).normalized()
        grow(tpath[k], d, length, tradii[k] * 0.55, P["depth"] - 2, lift_bias=-droop)
    return branches, spots


def canopy(bm, col, spots, rng, cell, scale, squash, samples):
    """Lumpy blossom masses: spots merged on a grid, one displaced icosphere each.
    Appends (point, outward normal, mass radius) surface samples for the flowers."""
    cells = {}
    for pos, size in spots:
        key = (round(pos.x / cell), round(pos.y / cell), round(pos.z / cell))
        c = cells.setdefault(key, [Vector(), 0.0, 0])
        c[0] += pos; c[1] = max(c[1], size); c[2] += 1
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
    unit = [v.co.copy() for v in tmp.verts]
    tris = [[v.index for v in f.verts] for f in tmp.faces]
    tmp.free()
    zs = [c[0].z / c[2] for c in cells.values()]
    zlo, zhi = min(zs), max(zs)
    n = 0
    for (sum_p, size, cnt) in cells.values():
        centre = sum_p / cnt
        r = size * scale * (0.85 + 0.12 * min(cnt, 4)) * rng.uniform(0.85, 1.15)
        seed = Vector((rng.uniform(0, 100), rng.uniform(0, 100), rng.uniform(0, 100)))
        vs = []
        for u in unit:
            lump = 1.0 + 0.32 * noise.noise(u * 1.8 + seed) + 0.14 * noise.noise(u * 4.1 + seed)
            p = Vector((u.x * r * lump, u.y * r * lump, u.z * r * lump * squash))
            vs.append(bm.verts.new(centre + p))
            if u.z > -0.35:  # upper / outer surface: where the flowers sit
                samples.append((centre + p, Vector((u.x, u.y, u.z * 1.6)).normalized(), r))
        hk = (centre.z - zlo) / max(zhi - zlo, 1e-3)  # higher masses are paler (moonlit)
        for t in tris:
            f = bm.faces.new([vs[i] for i in t])
            for l in f.loops:
                up = (l.vert.co.z - centre.z) / max(r * squash, 1e-3)   # -1 under .. 1 top
                k = max(0.0, min(1.0, 0.5 + 0.5 * up)) * 0.7 + hk * 0.3
                c0, c1 = (0.62, 0.34, 0.46), (0.97, 0.80, 0.87)        # shadowed rose -> pale blossom
                l[col] = tuple(c0[j] + (c1[j] - c0[j]) * k for j in range(3)) + (1.0,)
        n += 1
    return n


def build_tree(sc, prefix, seed, P):
    rng = random.Random(seed)
    branches, spots = grow_tree(rng, P)
    bm = bmesh.new(); col = color_layer(bm)
    for path, radii, depth in branches:
        ring = 8 if depth >= P["depth"] - 1 else (6 if depth >= 2 else 4)
        tube(bm, col, path, radii, ring, (0.055, 0.042, 0.038), (0.09, 0.07, 0.062))
    wood = to_object(sc, prefix + "_Wood", bm)

    bm = bmesh.new(); col = color_layer(bm)
    samples = []
    masses = canopy(bm, col, spots, rng, P["cell"], P["mass"], P["squash"], samples)
    can = to_object(sc, prefix + "_Canopy", bm)

    bm = bmesh.new(); col = color_layer(bm)
    uv = bm.loops.layers.uv.new("UVMap")
    pinks = [(0.98, 0.80, 0.87), (0.99, 0.86, 0.91), (0.95, 0.70, 0.80), (1.0, 0.93, 0.95)]
    n = 0
    # Flowers on the masses' surface (slightly proud of it, a few loose at the edge),
    # so every mass is covered in visible blossom with a soft, broken outline.
    want = int(len(spots) * P["per_cluster"])
    for i in range(want):
        pnt, nrm0, r = samples[rng.randrange(len(samples))]
        lift = r * (0.04 + (0.35 * rng.random() ** 3))
        centre = pnt + nrm0 * lift
        nrm = (nrm0 * 0.7 + Vector((0, 0, 0.5)) + Vector((rng.gauss(0, 0.35), rng.gauss(0, 0.35), 0))).normalized()
        t = pinks[rng.randrange(len(pinks))]
        flower(bm, col, uv, centre, nrm, P["flower"] * rng.uniform(0.8, 1.25), rng, (*t, 1.0))
        n += 1
    blossom = to_object(sc, prefix + "_Blossom", bm)
    return (wood, can, blossom), n, masses


HERO = dict(HERO1, trunk=1.8, radius=0.24, lean=(0.34, 0.06), spread=1.45,
            len={4: (1.0, 1.15), 3: (0.66, 0.8)}, per_cluster=6, flower=0.09,
            cell=0.75, mass=0.78, squash=0.5,
            # two long limbs reaching out (local +x faces the pond once placed)
            reach=[(0.8, 0.15, 3.4, 0.55, -0.035), (0.6, -0.6, 2.7, 0.6, -0.03)])
MEDIUM = dict(HERO1, depth=4, trunk=1.5, radius=0.18, seg=0.3, lean=(-0.1, 0.18), spread=1.2,
              len={4: (0.8, 0.95), 3: (0.6, 0.74)}, per_cluster=5, flower=0.085,
              cell=0.65, mass=0.8, squash=0.68,
              # rounder and more upright than the hero: a different silhouette
              lift={4: 0.12, 3: 0.06, 2: 0.01, 1: -0.02, 0: -0.04}, up={4: 0.65, 3: 0.4, 2: 0.22, 1: 0.1})
SMALL = dict(SMALL1, per_cluster=5, cell=0.55, mass=0.8, squash=0.58)


def grass_tall(sc, rng):
    """Taller, finer meadow grass with a few seed heads (fills between tufts)."""
    bm = bmesh.new(); col = color_layer(bm)
    for i in range(20):
        az = rng.uniform(0, TAU)
        base = Vector((rng.gauss(0, 0.1), rng.gauss(0, 0.1), 0))
        blade(bm, col, base, az, rng.uniform(0.45, 0.85), rng.uniform(0.008, 0.014), rng.uniform(0.2, 0.55),
              (0.04, 0.08, 0.06), (0.36, 0.44, 0.32), segs=4)
    return to_object(sc, "Kit_GrassTall", bm)


def shrub(sc, rng):
    """A clipped azalea mound (karikomi): a soft, lumpy, flattened dome."""
    bm = bmesh.new(); col = color_layer(bm)
    tmp = bmesh.new()
    bmesh.ops.create_icosphere(tmp, subdivisions=3, radius=1.0)
    unit = [v.co.copy() for v in tmp.verts]
    tris = [[v.index for v in f.verts] for f in tmp.faces]
    tmp.free()
    seed = Vector((3.1, 7.7, 1.3))
    vs = []
    for u in unit:
        lump = 1.0 + 0.1 * noise.noise(u * 2.2 + seed) + 0.06 * noise.noise(u * 6.0 + seed)
        z = u.z if u.z > -0.15 else -0.15  # flat base
        vs.append(bm.verts.new(Vector((u.x * 0.75 * lump, u.y * 0.75 * lump, (z + 0.15) * 0.48 * lump))))
    for t in tris:
        f = bm.faces.new([vs[i] for i in t])
        for l in f.loops:
            k = min(1.0, max(0.0, l.vert.co.z / 0.55))
            n = 0.5 + 0.5 * noise.noise(l.vert.co * 9.0)
            c0, c1 = (0.03, 0.07, 0.05), (0.16, 0.27, 0.19)
            l[col] = tuple((c0[j] + (c1[j] - c0[j]) * k) * (0.8 + 0.4 * n) for j in range(3)) + (1.0,)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return to_object(sc, "Kit_Shrub", bm)


def groundcover(sc, rng):
    """Low ground cover: a flat clump of small rounded leaves (ivy / fern-like)."""
    bm = bmesh.new(); col = color_layer(bm)
    for i in range(26):
        r = 0.32 * rng.random() ** 0.6
        a = rng.uniform(0, TAU)
        c = Vector((math.cos(a) * r, math.sin(a) * r, 0.02 + 0.06 * rng.random()))
        nrm = Vector((rng.gauss(0, 0.35), rng.gauss(0, 0.35), 1)).normalized()
        u = nrm.cross(Vector((1, 0, 0))).normalized(); v = nrm.cross(u)
        s = rng.uniform(0.05, 0.09)
        ring = [bm.verts.new(c + (u * math.cos(k * TAU / 6) * 1.3 + v * math.sin(k * TAU / 6)) * s) for k in range(6)]
        f = bm.faces.new(ring)
        g = rng.uniform(0.7, 1.15)
        for l in f.loops:
            l[col] = (0.07 * g, 0.16 * g, 0.11 * g, 1.0)
    return to_object(sc, "Kit_Groundcover", bm)


def assign_materials(sc):
    img = sakura_image()
    bark, bloom, plant = material("SG_CherryBark", 0.9), material("SG_Blossom", 0.6, img), material("SG_Plant", 0.7)
    mass = material("SG_Canopy", 0.8)
    for o in sc.objects:
        if o.type == 'MESH':
            o.data.materials.clear()
            o.data.materials.append(bloom if "Blossom" in o.name else mass if "Canopy" in o.name
                                    else bark if "Wood" in o.name else plant)


def build_all():
    sc = new_scene()
    info = {}
    for i, (name, seed, P) in enumerate([("Cherry_Hero", 0x5A4B, HERO), ("Cherry_Medium", 0x7C21, MEDIUM),
                                          ("Cherry_Small", 0x51DE, SMALL)]):
        objs, n, masses = build_tree(sc, name, seed, P)
        for o in objs:
            o.location.x = i * 10
        info[name] = (n, masses)
    rng = random.Random(0x6A55)
    for k, make in enumerate([grass_tuft, grass_tall, reeds, iris, shrub, groundcover]):
        o = make(sc, rng); o.location = (-4 + k * 1.5, -4, 0)
    assign_materials(sc)
    stats = {o.name: len(o.data.polygons) for o in sc.objects}
    return sc, stats, info


def export_kit(sc, glb):
    """As v1's export (per-vertex BYTE colours, no normals, one colour set,
    meshopt), but without operators for the colour conversion, so it also runs
    headless:  blender -b --factory-startup --python <runner that execs this file>."""
    import numpy as np
    for o in sc.objects:
        if o.type != 'MESH':
            continue
        me = o.data
        a = me.color_attributes.get("Col")
        if a and "Blossom" in o.name:
            # The flowers' random tints barely compress (a third of the file); the
            # web page tints each flower from its position instead (gardenLife.js).
            me.color_attributes.remove(a)
            o.location = (0, 0, 0)
            continue
        if a and a.domain != 'POINT':
            n = len(me.loops)
            cols = np.zeros(n * 4, np.float32); a.data.foreach_get("color", cols)
            vidx = np.zeros(n, np.int32); me.loops.foreach_get("vertex_index", vidx)
            acc = np.zeros((len(me.vertices), 4), np.float32); cnt = np.zeros(len(me.vertices), np.float32)
            np.add.at(acc, vidx, cols.reshape(n, 4)); np.add.at(cnt, vidx, 1)
            acc /= np.maximum(cnt, 1)[:, None]
            me.color_attributes.remove(a)
            b = me.color_attributes.new("Col", 'BYTE_COLOR', 'POINT')
            b.data.foreach_set("color", acc.ravel())
            me.color_attributes.active_color = b
        o.location = (0, 0, 0)
    vl = sc.view_layers[0]
    for o in sc.objects:
        o.select_set(o.type == 'MESH', view_layer=vl)
    with bpy.context.temp_override(scene=sc, view_layer=vl):
        bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=True,
            export_yup=True, export_normals=False, export_texcoords=True, export_materials='EXPORT',
            export_image_format='AUTO', export_vertex_color='ACTIVE', export_all_vertex_colors=False,
            export_active_vertex_color_when_no_material=False, export_meshopt_compression_enable=True)

if __name__ == "__main__" or True:
    _sc, _stats, _info = build_all()
    print("faces", _stats, "flowers/masses", _info)
    # To publish: export_kit(_sc, ".../public/models/garden/cherry_kit_v2.glb")
