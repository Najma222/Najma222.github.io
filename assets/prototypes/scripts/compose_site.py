# blender -b sg_garden_prototype.blend --python compose_site.py -- <building> <out_prefix> [garden]
#   building: current | teahouse | azumaya | tsuridono
#   garden:   add the lotus / pathway prototype (bridge, moss path, stepping stones)
# Builds a NEW composition file from the garden_v5 scene's atmosphere (world, moon,
# moonlight, ridges, mirror water) + the live website scene exported from the
# browser (assets/prototypes/website_scene_vB.glb: terrain, garden kit, lanterns,
# lotus, pier, boat) and renders it through the website's own start camera
# (Version B: ?look=blender&comp=far, desktop 16:9). The garden file is never saved.
import bpy, bmesh, sys, os, math, json, random, importlib.util
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
building, out_prefix = argv[0], argv[1]
with_garden = len(argv) > 2 and argv[2] == "garden"
here = os.path.dirname(os.path.abspath(__file__))
proto = os.path.dirname(here)
site = json.load(open(os.path.join(proto, "website_layout.json")))
W = lambda x, z, y=0.0: Vector((x, -z, y))          # website (three) -> Blender
scn = bpy.context.scene

# 1. Keep garden_v5's atmosphere only.
KEEP = ("SG_Moon_Sky", "SG_MoonHalo_Sky", "SG_Moonlight", "SG_Water", "SG_RidgeFar", "SG_RidgeMid", "SG_RidgeNear")
for o in list(scn.objects):
    if o.type != "CAMERA" and not o.name.startswith(KEEP):
        bpy.data.objects.remove(o, do_unlink=True)

# 2. The website scene.
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(proto, "website_scene_vB.glb"))
imported = [o for o in bpy.data.objects if o not in before]
for o in imported:
    if o.name.startswith(("ridge:", "lake", "stars", "sky")):
        bpy.data.objects.remove(o, do_unlink=True)
imported = [o for o in bpy.data.objects if o not in before]

def mat(name, rgb, rough=0.8, emit=None, strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1); b.inputs["Emission Strength"].default_value = strength
    return m
M_BANK = mat("SG_Site_Bank", (0.028, 0.032, 0.034), 0.92)
M_MOSS = mat("SG_Moss", (0.05, 0.1, 0.06), 0.9)
M_EARTH = mat("SG_Site_Earth", (0.07, 0.055, 0.04), 0.95)
M_WOOD = mat("SG_DarkCedar", (0.055, 0.036, 0.026), 0.55)
M_STONE = mat("SG_Granite", (0.16, 0.17, 0.18), 0.85)

terrain = None
for o in imported:
    if o.type != "MESH":
        continue
    n = o.name
    if n.startswith("shoreBank"):
        terrain = o
        o.data.materials.clear(); o.data.materials.append(M_BANK)
    for slot in o.material_slots:
        m = slot.material
        if not m or not m.use_nodes:
            continue
        b = next((x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"), None)
        if b is None:
            continue
        if "Paper" in m.name:          # the frozen lantern's paper: lit, warm (as in garden_v5)
            b.inputs["Emission Strength"].default_value = 3.0
        if m.name.startswith("garden") or "glow" in m.name.lower():
            pass

# BVH of the terrain, for heights.
bvh = None
if terrain:
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new(); bm.from_object(terrain, dg); bm.transform(terrain.matrix_world)
    bvh = BVHTree.FromBMesh(bm); bm.free()
def ground(p):
    if not bvh:
        return 0.0
    hit = bvh.ray_cast(Vector((p.x, p.y, 50)), Vector((0, 0, -1)))
    return hit[0].z if hit[0] else -1.0

# 3. Swap the pavilion (merged into the garden meshes) for a prototype building.
CENTER = W(9.5, -30.5, 1.18)
WEB_HOOK_Z = 1.2 + 3.47 * 1.26
lantern6 = next((o for o in imported if o.name.startswith("lantern:") and "deepfake" in o.name), None)
if building != "current":
    for o in imported:
        if o.type == "MESH" and o.name.startswith("garden:"):
            bm = bmesh.new(); bm.from_mesh(o.data)
            mw = o.matrix_world
            kill = [v for v in bm.verts if (lambda w: 6.0 < w.x < 13.2 and 26.6 < w.y < 34.6 and w.z > 1.0)(mw @ v.co)]
            bmesh.ops.delete(bm, geom=kill, context="VERTS"); bm.to_mesh(o.data); bm.free()
    spec = importlib.util.spec_from_file_location("sg_buildings", os.path.join(here, "sg_buildings.py"))
    B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
    root = B.DESIGNS[building]()
    root.location = CENTER
    bpy.context.view_layer.update()
    hook = next(o for o in scn.objects if o.name.startswith("SG_Bldg_Hook"))
    if lantern6:
        lantern6.location.z += hook.matrix_world.translation.z - WEB_HOOK_Z

# 4. Warm light at every lantern (as garden_v5's 90 W lantern lights, a little softer).
for o in imported:
    if o.name.startswith("lantern:"):
        L = bpy.data.lights.new("SG_Site_LanternLight", "POINT"); L.energy = 70; L.color = (1.0, 0.66, 0.33); L.shadow_soft_size = 0.35
        lo = bpy.data.objects.new("SG_Site_LanternLight", L); scn.collection.objects.link(lo)
        lo.location = o.matrix_world.translation + Vector((0, 0, 0.1))

# 5. Garden prototype: lotus clusters, arched bridge, moss path, stepping stones.
route = [W(x, z) for x, z in site["route"]]
slots = [W(x, z) for x, z in site["slots"]]
def clear_of_route(p, r):
    return min((p - q).length for q in route) >= r
rng = random.Random(7)

def stone(p, rx, ry, top):
    me = bpy.data.meshes.new("SG_Site_Stone"); bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:
        k = 0.85 + rng.random() * 0.25
        v.co = Vector((v.co.x * rx * k, v.co.y * ry * k, min(v.co.z, 0.5) * 0.35 * k))
    bm.to_mesh(me); bm.free(); me.materials.append(M_STONE)
    o = bpy.data.objects.new("SG_Site_Stone", me); scn.collection.objects.link(o)
    o.location = (p.x, p.y, top - 0.17); o.rotation_euler = (0, 0, rng.random() * 6.3)

if with_garden:
    # --- lotus: natural clusters from the Blender lotus kit
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(proto), "..", "public", "models", "garden", "lotus_kit.glb"))
    kit = {o.name.split(".")[0]: o for o in bpy.data.objects if o not in before and o.parent is None}
    for o in kit.values():
        o.location = (0, 0, -50)                      # templates out of sight
    for o in imported:                                  # the website's current lotus is replaced
        if o.name.startswith("lotus"):
            o.hide_render = True
    def place(name, p, s, z=0.0, tilt=0.0):
        src = kit.get(name)
        if not src:
            return
        c = src.copy(); scn.collection.objects.link(c)
        for ch in src.children_recursive:
            cc = ch.copy(); scn.collection.objects.link(cc); cc.parent = c
        c.location = (p.x, p.y, z); c.scale = (s, s, s); c.rotation_euler = (tilt, rng.uniform(-tilt, tilt), rng.random() * 6.3)
    centres = [W(15.8, -8.8), W(5.0, -33.4), W(-21.4, -24.6), W(-11.6, -4.0), W(-0.6, -33.6), W(18.6, -24.4)]
    used = []
    for c in centres:
        if not clear_of_route(c, 3.2) or ground(c) > -0.15 or any((c - s).length < 2.4 for s in slots):
            print("skip lotus cluster", tuple(round(v, 1) for v in c)); continue
        used.append(c)
        n = rng.randint(6, 10)
        for i in range(n):
            a = rng.random() * 6.3; r = 0.3 + rng.random() * 1.6
            p = c + Vector((math.cos(a) * r, math.sin(a) * r, 0))
            if not clear_of_route(p, 1.8) or ground(p) > -0.1:
                continue
            if rng.random() < 0.3:   # emergent leaves stand on stems at different heights
                place("Kit_LeafRaised", p, rng.uniform(0.7, 1.2), rng.uniform(0.05, 0.45), 0.15)
            else:
                place(rng.choice(["Kit_LeafFlat", "Kit_LeafFlat2"]), p, rng.uniform(0.55, 1.1), 0.0)
        for i in range(rng.randint(1, 2)):
            a = rng.random() * 6.3; p = c + Vector((math.cos(a) * 0.6, math.sin(a) * 0.6, 0))
            place(rng.choice(["Kit_FlowerPink", "Kit_FlowerIvory"]), p, rng.uniform(0.95, 1.25), rng.uniform(0.0, 0.25), 0.06)
        for i in range(rng.randint(1, 2)):
            a = rng.random() * 6.3; p = c + Vector((math.cos(a) * 0.9, math.sin(a) * 0.9, 0))
            place("Kit_Bud", p, rng.uniform(0.7, 1.15), rng.uniform(0.0, 0.35), 0.1)
    print("lotus clusters", len(used))

    # --- arched dark-wood bridge (soribashi) over the island <-> east-bank channel
    b0, b1 = site["bridge"]["start"], site["bridge"]["end"]
    A, Bp = W(b0["x"], b0["z"]), W(b1["x"], b1["z"])
    za, zb = max(0.4, ground(A)), max(0.4, ground(Bp))
    d = (Bp - A); L_ = d.length; d.normalize(); side = Vector((-d.y, d.x, 0))
    def deck(t):
        return A + d * (L_ * t) + Vector((0, 0, za + (zb - za) * t + 1.15 * math.sin(math.pi * t)))
    N = 30
    for i in range(N):
        p = deck((i + 0.5) / N)
        me = bpy.data.meshes.new("SG_Site_Plank"); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(me); bm.free()
        me.materials.append(M_WOOD); o = bpy.data.objects.new("SG_Site_Plank", me); scn.collection.objects.link(o)
        p2 = deck((i + 1) / N) - deck(i / N)
        o.location = p; o.scale = (L_ / N * 0.96, 1.9, 0.07)
        o.rotation_euler = (0, -math.atan2(p2.z, p2.length), math.atan2(d.y, d.x))
    for s in (-1, 1):
        for rail_h, w in ((0.0, 0.14), (0.82, 0.07)):
            cu = bpy.data.curves.new("SG_Site_Rail", "CURVE"); cu.dimensions = "3D"
            sp = cu.splines.new("POLY"); pts = [deck(i / 24) + side * s * 0.98 + Vector((0, 0, rail_h - 0.05)) for i in range(25)]
            sp.points.add(len(pts) - 1)
            for pp, v in zip(sp.points, pts): pp.co = (*v, 1)
            cu.bevel_depth = w / 2; cu.use_fill_caps = True
            o = bpy.data.objects.new("SG_Site_Rail", cu); o.data.materials.append(M_WOOD); scn.collection.objects.link(o)
        for i in range(0, 25, 3):
            p = deck(i / 24) + side * s * 0.98
            me = bpy.data.meshes.new("SG_Site_Post"); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(me); bm.free()
            me.materials.append(M_WOOD); o = bpy.data.objects.new("SG_Site_Post", me); scn.collection.objects.link(o)
            o.location = p + Vector((0, 0, 0.4)); o.scale = (0.09, 0.09, 0.95)
    for t in (0.2, 0.5, 0.8):     # piers into the water
        for s in (-1, 1):
            p = deck(t) + side * s * 0.8
            me = bpy.data.meshes.new("SG_Site_Pile"); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(me); bm.free()
            me.materials.append(M_WOOD); o = bpy.data.objects.new("SG_Site_Pile", me); scn.collection.objects.link(o)
            o.location = (p.x, p.y, (p.z - 0.6) / 2); o.scale = (0.16, 0.16, p.z + 0.6)

    # --- a mossy path along the east bank, from the bridge foot toward the east lantern
    path_pts = [W(24.6, -29.2), W(25.6, -25.4), W(25.4, -21.6), W(24.4, -18.8)]
    verts, faces = [], []
    samples = []
    for i in range(len(path_pts) - 1):
        for k in range(8):
            samples.append(path_pts[i].lerp(path_pts[i + 1], k / 8))
    samples.append(path_pts[-1])
    for i, p in enumerate(samples):
        nxt = samples[min(i + 1, len(samples) - 1)] - samples[max(i - 1, 0)]
        sd = Vector((-nxt.y, nxt.x, 0)).normalized() * (0.55 + 0.12 * math.sin(i * 1.7))
        for q in (p - sd, p + sd):
            verts.append((q.x, q.y, ground(q) + 0.03))
        if i:
            faces.append((2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i))
    me = bpy.data.meshes.new("SG_Site_MossPath"); me.from_pydata(verts, [], faces); me.materials.append(M_MOSS)
    scn.collection.objects.link(bpy.data.objects.new("SG_Site_MossPath", me))

    # --- stepping stones near two shores only (never across the pond)
    for (x, z, rx, ry) in [(5.4, -27.0, 0.55, 0.45), (4.4, -26.2, 0.45, 0.4), (3.6, -27.4, 0.4, 0.35)]:   # island landing
        p = W(x, z); stone(p, rx, ry, max(0.12, ground(p) + 0.12))
    for (x, z, rx, ry) in [(-24.6, -16.6, 0.55, 0.45), (-25.4, -15.0, 0.5, 0.42), (-25.9, -13.4, 0.45, 0.4)]:  # west bank
        p = W(x, z); stone(p, rx, ry, max(0.12, ground(p) + 0.12))

# 6. The website's start camera (Version B, desktop 16:9).
cam = bpy.data.objects.new("SG_WebCam", bpy.data.cameras.new("SG_WebCam"))
scn.collection.objects.link(cam)
cam.data.sensor_fit = "VERTICAL"; cam.data.angle_y = math.radians(50)
cam.location = W(0, 14.4, 3.1)
cam.rotation_euler = (W(0, -24, 1.35) - cam.location).to_track_quat("-Z", "Y").to_euler()
scn.camera = cam
scn.render.resolution_x, scn.render.resolution_y = 1366, 768
scn.render.resolution_percentage = 70
scn.eevee.taa_render_samples = 32

tag = building + ("_garden" if with_garden else "")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(proto, f"sg_site_composition_{tag}.blend"), copy=True)
scn.render.filepath = f"{out_prefix}_{tag}_webcam.png"
bpy.ops.render.render(write_still=True)

# A closer view from the boat's About stop, looking at the island.
if building != "current":
    cam.location = W(1.6, -24.0, 2.6)
    cam.data.angle_y = math.radians(46)
    cam.rotation_euler = ((CENTER + Vector((0, 0, 2.0))) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scn.render.filepath = f"{out_prefix}_{tag}_aboutstop.png"
    bpy.ops.render.render(write_still=True)
print("OK", tag)
