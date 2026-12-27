# Starfall Lantern Garden: cherry kit v3 ("no more pink blobs").
# Reuses v2 (which reuses v1) for the helpers and the vegetation pieces, and
# rebuilds the trees so they read as mature cherries:
#   - visible structure: a thicker, leaning, slightly twisted trunk, long limbs,
#     smaller branches and fine twigs (more depth than v2);
#   - blossom in MANY small clusters at the outer twigs only, with gaps between them
#     (no merged masses), so the dark branching shows through the crown;
#   - clusters vary between soft pink, blush, pale pink and ivory; their undersides
#     are a deep shadowed rose (the darker inner crown); flowers sit on the clusters
#     and a few hang loose along the twigs, breaking the silhouette;
#   - five shapes: Cherry_Hero (east bank, limbs over the water), Cherry_Medium
#     (rounder, upright), Cherry_Small, Cherry_Wide (broad and low, spreading) and
#     Cherry_Young (slender, open).
# Pieces keep v2's names (<Tree>_Wood / _Canopy / _Blossom) so the web code is the
# same. Saved to assets/prototypes/sg_cherry_vegetation_kit_v3.blend, exported to
# public/models/garden/cherry_kit_v3.glb (export_kit from v2). Deterministic.
# Headless:  blender -b --factory-startup --python <runner>  (see the runner below).
import bpy, bmesh, math, random, os
from mathutils import Vector, noise

HERE = os.path.dirname(__file__) if "__file__" in globals() else globals().get("SG_SCRIPTS", "")
V2 = os.path.join(HERE, "sg_cherry_kit_v2.py")
_ns = {"__name__": "sg_cherry_kit_v2_lib", "__file__": V2, "SG_V1_PATH": os.path.join(HERE, "sg_cherry_kit.py")}
_src = open(V2, encoding="utf-8").read().replace('if __name__ == "__main__" or True:', "if False:")
exec(compile(_src, V2, "exec"), _ns)
tube, flower, color_layer, to_object = _ns["tube"], _ns["flower"], _ns["color_layer"], _ns["to_object"]
material, sakura_image, export_kit = _ns["material"], _ns["sakura_image"], _ns["export_kit"]
grass_tuft, grass_tall, reeds, iris, shrub, groundcover = (_ns[k] for k in ("grass_tuft", "grass_tall", "reeds", "iris", "shrub", "groundcover"))
TAU = math.tau

# Cluster colours (top tint): soft pink, blush, pale pink, ivory.
TINTS = [(0.97, 0.76, 0.85), (0.95, 0.66, 0.78), (0.99, 0.86, 0.91), (1.0, 0.94, 0.93)]
UNDER = (0.46, 0.2, 0.32)  # the shadowed rose of the inner crown


def new_scene():
    sc = bpy.data.scenes.get("SG_CherryKit_v3") or bpy.data.scenes.new("SG_CherryKit_v3")
    if bpy.context.window:
        bpy.context.window.scene = sc
    for o in list(sc.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    return sc


def grow_tree(rng, P):
    """Recursive growth (as v1/v2) with blossom spots only on the OUTER part of the
    finest branches (depth <= 1), so trunk and limbs stay bare and visible."""
    branches, spots = [], []

    def grow(start, d, length, radius, depth, lift_bias=0.0):
        segs = max(3, int(length / P["seg"]))
        path, radii = [start.copy()], [radius * (1.3 if depth == P["depth"] else 1.0)]
        p, d = start.copy(), d.copy()
        for s in range(segs):
            w = P["wobble"] * (1.4 if depth <= 1 else 1.0)
            d = (d + Vector((rng.gauss(0, w), rng.gauss(0, w), rng.gauss(0, w * 0.5)))
                 + Vector((0, 0, P["lift"][depth] + lift_bias))).normalized()
            p = p + d * (length / segs)
            path.append(p.copy())
            radii.append(max(P.get("twig_r", 0.01), radius * (1.0 - 0.55 * (s + 1) / segs)))
        branches.append((path, radii, depth))
        if depth <= 1:
            for k in range(1, len(path)):
                f = k / (len(path) - 1)
                if f < P["bare"]:                       # the inner part of a twig stays bare
                    continue
                if rng.random() < P["gap"]:             # gaps between the clusters
                    continue
                spots.append((path[k], P["cluster"] * (1.0 if depth == 0 else 0.85) * rng.uniform(0.7, 1.25)))
        if depth == 0:
            return path, radii
        kids = P["kids"][depth]
        for c in range(kids):
            k = min(int(len(path) * rng.uniform(0.35, 0.95)), len(path) - 1)
            base = path[k]
            az = math.atan2(d.y, d.x) + (c - (kids - 1) / 2) * P["spread"] + rng.gauss(0, 0.4)
            out = Vector((math.cos(az), math.sin(az), 0))
            nd = (d * P["follow"] + out * (1 - P["follow"]) + Vector((0, 0, P["up"][depth]))).normalized()
            if depth == P["depth"] and c == kids // 2:
                nd = (d + out * 0.25 + Vector((0, 0, P.get("leader", 0.7)))).normalized()
            lo, hi = P["len"].get(depth, (0.62, 0.8))
            grow(base, nd, length * rng.uniform(lo, hi), radii[k] * P["taper"], depth - 1)
        return path, radii

    trunk_d = Vector((P["lean"][0], P["lean"][1], 1)).normalized()
    tpath, tradii = grow(Vector((0, 0, -0.15)), trunk_d, P["trunk"], P["radius"], P["depth"])
    for frac, az, length, elev, droop in P.get("reach", []):
        k = min(int(len(tpath) * frac), len(tpath) - 1)
        d = Vector((math.cos(az), math.sin(az), elev)).normalized()
        grow(tpath[k], d, length, tradii[k] * 0.6, P["depth"] - 1, lift_bias=-droop)
    return branches, spots


def clusters(bm, col, spots, rng, P, samples):
    """Small lumpy blossom clusters: nearby spots merge only within a small cell,
    each cluster one displaced icosphere, pale on top, deep rose underneath."""
    cell = P["cell"]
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
    n = 0
    for (sum_p, size, cnt) in cells.values():
        centre = sum_p / cnt
        r = size * P["mass"] * (0.9 + 0.08 * min(cnt, 3)) * rng.uniform(0.8, 1.2)
        seed = Vector((rng.uniform(0, 100), rng.uniform(0, 100), rng.uniform(0, 100)))
        tint = TINTS[rng.randrange(len(TINTS))]
        vs = []
        for u in unit:
            lump = 1.0 + 0.38 * noise.noise(u * 2.2 + seed) + 0.18 * noise.noise(u * 5.0 + seed)
            p = Vector((u.x * r * lump * 1.15, u.y * r * lump * 1.15, u.z * r * lump * P["squash"]))
            vs.append(bm.verts.new(centre + p))
            if u.z > -0.3:
                samples.append((centre + p, Vector((u.x, u.y, u.z * 1.5)).normalized(), r))
        for t in tris:
            f = bm.faces.new([vs[i] for i in t])
            for l in f.loops:
                up = (l.vert.co.z - centre.z) / max(r * P["squash"], 1e-3)
                k = max(0.0, min(1.0, 0.62 + 0.55 * up))
                k = k * k * (3 - 2 * k)
                l[col] = tuple(UNDER[j] + (tint[j] - UNDER[j]) * k for j in range(3)) + (1.0,)
        n += 1
    return n


def build_tree(sc, prefix, seed, P):
    rng = random.Random(seed)
    branches, spots = grow_tree(rng, P)
    bm = bmesh.new(); col = color_layer(bm)
    for path, radii, depth in branches:
        ring = 9 if depth >= P["depth"] else 7 if depth >= P["depth"] - 1 else (5 if depth >= 2 else 4 if depth == 1 else 3)
        # dark bark, a little lighter (moonlit grey-brown) toward the tips
        tube(bm, col, path, radii, ring, (0.05, 0.038, 0.034), (0.12, 0.095, 0.085))
    wood = to_object(sc, prefix + "_Wood", bm)

    bm = bmesh.new(); col = color_layer(bm)
    samples = []
    count = clusters(bm, col, spots, rng, P, samples)
    can = to_object(sc, prefix + "_Canopy", bm)

    bm = bmesh.new(); col = color_layer(bm)
    uv = bm.loops.layers.uv.new("UVMap")
    n = 0
    want = int(count * P["per_cluster"])
    for i in range(want):
        pnt, nrm0, r = samples[rng.randrange(len(samples))]
        lift = r * (0.05 + 0.3 * rng.random() ** 3)
        centre = pnt + nrm0 * lift
        nrm = (nrm0 * 0.7 + Vector((0, 0, 0.45)) + Vector((rng.gauss(0, 0.35), rng.gauss(0, 0.35), 0))).normalized()
        flower(bm, col, uv, centre, nrm, P["flower"] * rng.uniform(0.8, 1.3), rng, (1, 1, 1, 1.0))
        n += 1
    # loose flowers along the bare outer twigs (between the clusters)
    for path, radii, depth in branches:
        if depth > 1:
            continue
        for k in range(1, len(path)):
            if rng.random() < P["loose"]:
                nrm = Vector((rng.gauss(0, 1), rng.gauss(0, 1), 0.6)).normalized()
                flower(bm, col, uv, path[k] + nrm * 0.04, nrm, P["flower"] * rng.uniform(0.7, 1.1), rng, (1, 1, 1, 1.0))
                n += 1
    blossom = to_object(sc, prefix + "_Blossom", bm)
    return (wood, can, blossom), n, count


BASE = dict(depth=5, trunk=1.9, radius=0.27, seg=0.28, wobble=0.16, lean=(0.32, 0.06), taper=0.6,
            lift={5: 0.05, 4: 0.02, 3: -0.01, 2: -0.03, 1: -0.05, 0: -0.07},
            up={5: 0.45, 4: 0.28, 3: 0.14, 2: 0.08, 1: 0.04},
            len={5: (0.95, 1.1), 4: (0.7, 0.85), 3: (0.62, 0.78)},
            kids={5: 3, 4: 3, 3: 3, 2: 2, 1: 2}, spread=1.25, follow=0.32,
            bare=0.35, gap=0.3, cluster=0.3, cell=0.34, mass=0.85, squash=0.62,
            per_cluster=8, loose=0.25, flower=0.1, twig_r=0.008)
# The hero: a wide leaning crown, two long limbs reaching out over the water (+x).
HERO = dict(BASE, leader=0.3, cell=0.42, gap=0.36, len={5: (0.9, 1.0), 4: (0.68, 0.82), 3: (0.62, 0.76)}, reach=[(0.75, 0.15, 3.6, 0.5, -0.03), (0.55, -0.6, 2.9, 0.55, -0.028)])
# Rounder and more upright.
MEDIUM = dict(BASE, depth=4, trunk=1.6, radius=0.2, lean=(-0.1, 0.18), spread=1.15,
              lift={4: 0.12, 3: 0.06, 2: 0.0, 1: -0.03, 0: -0.05}, up={4: 0.6, 3: 0.38, 2: 0.2, 1: 0.08},
              len={4: (0.85, 1.0), 3: (0.62, 0.76)}, kids={4: 3, 3: 3, 2: 3, 1: 2})
SMALL = dict(BASE, depth=4, trunk=1.35, radius=0.16, lean=(0.14, -0.06), len={4: (0.9, 1.05)},
             kids={4: 3, 3: 3, 2: 2, 1: 2}, up={4: 0.32, 3: 0.16, 2: 0.06, 1: 0.03},
             lift={4: 0.04, 3: 0.0, 2: -0.03, 1: -0.05, 0: -0.07}, cluster=0.27)
# Broad and low: limbs spread almost horizontally from a short trunk.
WIDE = dict(BASE, depth=4, trunk=1.2, radius=0.22, lean=(0.05, 0.08), spread=1.7, follow=0.2,
            lift={4: 0.0, 3: -0.02, 2: -0.04, 1: -0.06, 0: -0.07}, up={4: 0.22, 3: 0.1, 2: 0.05, 1: 0.02},
            len={4: (1.15, 1.3), 3: (0.7, 0.85)}, kids={4: 4, 3: 3, 2: 2, 1: 2})
# Slender and open: a tall young tree, few limbs, light blossom.
YOUNG = dict(BASE, depth=4, trunk=2.2, radius=0.13, lean=(-0.06, 0.04), spread=1.0,
             lift={4: 0.1, 3: 0.04, 2: 0.0, 1: -0.03, 0: -0.05}, up={4: 0.7, 3: 0.4, 2: 0.15, 1: 0.05},
             len={4: (0.7, 0.85), 3: (0.6, 0.72)}, kids={4: 2, 3: 3, 2: 2, 1: 2}, gap=0.42, cluster=0.25)

TREES = [("Cherry_Hero", 0x5A4B, HERO), ("Cherry_Medium", 0x7C21, MEDIUM), ("Cherry_Small", 0x51DE, SMALL),
         ("Cherry_Wide", 0x3B9D, WIDE), ("Cherry_Young", 0x2E61, YOUNG)]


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
    for i, (name, seed, P) in enumerate(TREES):
        objs, n, count = build_tree(sc, name, seed, P)
        for o in objs:
            o.location.x = i * 10
        info[name] = (n, count)
    rng = random.Random(0x6A55)
    for k, make in enumerate([grass_tuft, grass_tall, reeds, iris, shrub, groundcover]):
        o = make(sc, rng); o.location = (-4 + k * 1.5, -4, 0)
    assign_materials(sc)
    stats = {o.name: len(o.data.polygons) for o in sc.objects}
    return sc, stats, info


if __name__ == "__main__" or True:
    _sc, _stats, _info = build_all()
    print("faces", _stats, "flowers/clusters", _info)
