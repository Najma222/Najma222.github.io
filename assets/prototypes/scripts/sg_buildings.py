# Starfall Lantern Garden -- main building PROTOTYPES (Blender 5.x, bpy).
# Three architectural directions for the About landmark on the island:
#   teahouse  : sukiya-style chashitsu: raised floor, glowing shoji, engawa, irimoya roof
#   azumaya   : refined open pavilion: concave hogyo (pyramid) roof, rafters, hoju, benches
#   tsuridono : elevated water pavilion on stilts over the pond, railings, irimoya roof
# Everything is built at the origin (Blender Z up, front = -Y = toward the website
# camera) under one empty "SG_Bldg_<name>". Every design keeps an empty
# "SG_Bldg_Hook" at (0, -2.96, h): the existing project lantern hangs there.
# Japanese, not Chinese: gentle roof curves (mild sori), no flying eaves, no red.
import bpy, bmesh, math
from mathutils import Vector

HOOK_Y = -2.96  # = website PAVILION.z + 2.96 (three +z -> Blender -y)


def mat(name, rgb, rough=0.6, emit=None, strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


def materials():
    return {
        "timber": mat("SG_Bldg_Timber", (0.044, 0.026, 0.018), 0.6),       # #3b2a20-ish, dark natural wood
        "timber_l": mat("SG_Bldg_TimberWorn", (0.075, 0.05, 0.034), 0.65),  # worn floors / rails
        "roof": mat("SG_Bldg_Roof", (0.03, 0.03, 0.033), 0.85),              # cypress-bark / dark shingle
        "fascia": mat("SG_Bldg_Fascia", (0.06, 0.042, 0.03), 0.6),
        "stone": mat("SG_Granite", (0.16, 0.17, 0.18), 0.85),
        "plaster": mat("SG_Bldg_Plaster", (0.11, 0.095, 0.075), 0.9),        # earthen wall, dim
        "shoji": mat("SG_Bldg_Shoji", (0.45, 0.38, 0.28), 0.8, (1.0, 0.62, 0.32), 0.75),   # warm, not white
        "tatami": mat("SG_Bldg_Tatami", (0.16, 0.14, 0.07), 0.8),
        "metal": mat("SG_Bldg_Bronze", (0.09, 0.07, 0.04), 0.4),
    }


class Builder:
    def __init__(self, name):
        self.scn = bpy.context.scene
        self.root = bpy.data.objects.new(f"SG_Bldg_{name}", None)
        self.scn.collection.objects.link(self.root)
        self.M = materials()
        self.n = 0
        self.parent = self.root

    def _link(self, o):
        self.scn.collection.objects.link(o)
        o.parent = self.parent
        return o

    def group(self, name, loc=(0, 0, 0)):
        g = bpy.data.objects.new(name, None)
        g.location = loc
        self._link(g)
        return g

    def box(self, size, loc, m="timber", rot=(0, 0, 0)):
        self.n += 1
        me = bpy.data.meshes.new(f"SG_Bldg_box{self.n}")
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bm.to_mesh(me); bm.free()
        me.materials.append(self.M[m])
        o = bpy.data.objects.new(me.name, me)
        o.scale = size; o.location = loc; o.rotation_euler = rot
        return self._link(o)

    def post(self, x, y, z0, z1, w=0.18, m="timber"):
        return self.box((w, w, z1 - z0), (x, y, (z0 + z1) / 2), m)

    def beam(self, a, b, w, h, m="timber"):
        a, b = Vector(a), Vector(b)
        d = b - a
        o = self.box((d.length, w, h), (a + b) / 2, m)
        o.rotation_euler = (0, -math.asin(max(-1, min(1, d.z / d.length))), math.atan2(d.y, d.x))
        return o

    def grid_mesh(self, name, fn, nu, nv, m, solid=0.0):
        """fn(u, v) -> (x, y, z) with u, v in [0, 1]. Optional solidify thickness."""
        verts = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
        faces = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i)
                 for j in range(nv) for i in range(nu)]
        me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
        me.materials.append(self.M[m])
        o = self._link(bpy.data.objects.new(name, me))
        if solid:
            mod = o.modifiers.new("solid", "SOLIDIFY"); mod.thickness = solid; mod.offset = 1.0
        return o

    def hip_roof(self, name, z_eave, hx, hy, rx, height, t_top=1.0, lift=0.14, solid=0.14, profile=1.45):
        """Hip roof (ridge along x, half-length rx) with a concave Japanese profile
        and gently lifted corners. t_top < 1 truncates it (for an irimoya gable)."""
        def z_at(t, edge_u):
            return z_eave + height * (t ** profile) + lift * (abs(edge_u) ** 3) * (1 - t) ** 2
        def front(sign):
            def f(u, v):
                t = v * t_top
                w = hx + (rx - hx) * t
                uu = u * 2 - 1
                return (uu * w, sign * hy * (1 - t), z_at(t, uu))
            return f
        def side(sign):
            def f(u, v):
                t = v * t_top
                d = hy * (1 - t)
                uu = u * 2 - 1
                return (sign * (hx + (rx - hx) * t), uu * d, z_at(t, uu))
            return f
        parts = []
        for s in (-1, 1):
            parts.append(self.grid_mesh(f"{name}_f{s}", front(s), 16, 8, "roof", solid))
            parts.append(self.grid_mesh(f"{name}_s{s}", side(s), 10, 8, "roof", solid))
        # fascia boards along the eaves
        for s in (-1, 1):
            pts = [Vector((u * hx, s * hy, z_eave + lift * abs(u) ** 3 - 0.06)) for u in [k / 12 * 2 - 1 for k in range(13)]]
            for a, b in zip(pts[:-1], pts[1:]):
                self.beam(a, b, 0.1, 0.16, "fascia")
            pts = [Vector((s * hx, u * hy, z_eave + lift * abs(u) ** 3 - 0.06)) for u in [k / 10 * 2 - 1 for k in range(11)]]
            for a, b in zip(pts[:-1], pts[1:]):
                self.beam(a, b, 0.1, 0.16, "fascia")
        top = (z_at(t_top, 0), hx + (rx - hx) * t_top, hy * (1 - t_top))
        return parts, top

    def irimoya(self, name, z_eave, hx, hy, height, t_gable=0.55, solid=0.14):
        """Hip-and-gable: a truncated hip below, a gable roof above with timber
        pediments (tsuma) at both ends and a ridge beam with raised ends."""
        rx = hx * 0.62
        _, (zt, xt, yt) = self.hip_roof(name + "_hip", z_eave, hx, hy, rx, height, t_top=t_gable, solid=solid)
        z_ridge = z_eave + height * 1.3
        xg = xt * 0.84            # the gable sits back from the hip's top edge
        for s in (-1, 1):
            def g(u, v, s=s):
                yy = s * (yt + 0.12) * (1 - v)
                zz = zt + (z_ridge - zt) * (v ** 0.9)
                return ((u * 2 - 1) * (xg + 0.28), yy, zz)   # gable eaves overhang the pediment
            self.grid_mesh(f"{name}_gable{s}", g, 12, 6, "roof", solid)
        for s in (-1, 1):  # pediments
            me = bpy.data.meshes.new(f"{name}_tsuma{s}")
            me.from_pydata([(s * (xg - 0.05), -yt, zt), (s * (xg - 0.05), yt, zt), (s * (xg - 0.05), 0, z_ridge - 0.05)], [], [(0, 1, 2)])
            me.materials.append(self.M["timber"]); self._link(bpy.data.objects.new(me.name, me))
            for k in range(1, 4):  # vertical battens on the pediment
                yb = yt * (k / 4 * 2 - 1)
                zt2 = zt + (z_ridge - zt) * (1 - abs(yb) / yt)
                self.box((0.04, 0.04, zt2 - zt), (s * (xg - 0.03), yb, (zt + zt2) / 2), "fascia")
        self.box((2 * xg + 0.6, 0.16, 0.13), (0, 0, z_ridge + 0.05), "roof")        # ridge (thin)
        for s in (-1, 1):
            self.box((0.16, 0.2, 0.2), (s * (xg + 0.3), 0, z_ridge + 0.08), "roof")  # small ridge-end tiles
        return z_ridge

    def hook(self, z):
        h = bpy.data.objects.new("SG_Bldg_Hook", None)
        h.location = (0, HOOK_Y, z)
        self._link(h)
        self.box((0.08, 0.5, 0.08), (0, HOOK_Y + 0.22, z + 0.04), "timber")  # bracket the cord hangs from

    def light(self, name, loc, energy, color=(1.0, 0.66, 0.33), radius=0.3):
        L = bpy.data.lights.new(name, "POINT"); L.energy = energy; L.color = color; L.shadow_soft_size = radius
        o = bpy.data.objects.new(name, L); o.location = loc
        return self._link(o)


# ---------------------------------------------------------------- designs
def build_teahouse():
    b = Builder("teahouse")
    fl = 0.55                                   # raised floor
    W, D = 4.4, 3.6                             # main room + engawa footprint
    for x in (-W / 2, 0, W / 2):
        for y in (-D / 2, D / 2):
            b.box((0.42, 0.42, 0.3), (x, y, 0.12), "stone")       # stone footings
            b.post(x, y, 0.25, fl, 0.2)
    b.box((W + 0.2, D + 0.2, 0.12), (0, 0, fl), "timber_l")     # floor
    b.box((W - 0.9, D - 0.9, 0.04), (0.25, 0.25, fl + 0.08), "tatami")
    # engawa (veranda) along the front and the right side
    b.box((W + 1.0, 0.95, 0.08), (0, -D / 2 - 0.45, fl - 0.04), "timber_l")
    b.box((0.95, D + 1.0, 0.08), (W / 2 + 0.45, 0, fl - 0.04), "timber_l")
    b.box((1.1, 0.6, 0.22), (-0.6, -D / 2 - 1.3, 0.11), "stone")   # kutsunugi-ishi (step stone)
    H = 2.25
    rx0, rx1, ry0, ry1 = -W / 2 + 0.45, W / 2 - 0.45, -D / 2 + 0.45, D / 2 - 0.45
    for x in (rx0, (rx0 + rx1) / 2, rx1):
        for y in (ry0, ry1):
            b.post(x, y, fl, fl + H, 0.15)
    for x in (rx0, rx1):
        b.post(x, 0, fl, fl + H, 0.15)
    for y in (ry0, ry1):
        b.beam((rx0, y, fl + H), (rx1, y, fl + H), 0.16, 0.2)
    for x in (rx0, rx1):
        b.beam((x, ry0, fl + H), (x, ry1, fl + H), 0.16, 0.2)
    # shoji: glowing paper panels with kumiko grid (front and right walls)
    def shoji_wall(x0, y0, x1, y1, panels):
        for k in range(panels):
            a = Vector((x0, y0, 0)).lerp(Vector((x1, y1, 0)), (k + 0.04) / panels)
            c = Vector((x0, y0, 0)).lerp(Vector((x1, y1, 0)), (k + 0.96) / panels)
            mid = (a + c) / 2
            length = (c - a).length
            horiz = abs(x1 - x0) > abs(y1 - y0)
            size = (length, 0.03, H - 0.5) if horiz else (0.03, length, H - 0.5)
            b.box(size, (mid.x, mid.y, fl + 0.3 + (H - 0.5) / 2), "shoji")
            for r in range(1, 6):  # kumiko rails
                z = fl + 0.3 + (H - 0.5) * r / 6
                s2 = (length, 0.05, 0.025) if horiz else (0.05, length, 0.025)
                b.box(s2, (mid.x, mid.y, z), "timber")
            for r in range(1, 3):
                p = a.lerp(c, r / 3)
                b.box((0.025, 0.05, H - 0.5) if horiz else (0.05, 0.025, H - 0.5), (p.x, p.y, fl + 0.3 + (H - 0.5) / 2), "timber")
    shoji_wall(rx0 + 0.1, ry0, rx1 - 0.1, ry0, 4)
    shoji_wall(rx1, ry0 + 0.1, rx1, ry1 - 0.1, 3)
    b.box((rx1 - rx0, 0.12, H), (0, ry1, fl + H / 2), "plaster")   # back wall
    b.box((0.12, ry1 - ry0, H), (rx0, 0, fl + H / 2), "plaster")   # left wall
    b.box((rx1 - rx0, 0.06, 0.32), (0, ry0, fl + 0.16), "timber")  # koshi-ita (low board)
    b.light("SG_Bldg_Inner", (0.3, 0.3, fl + 1.5), 60)
    z_ridge = b.irimoya("SG_Bldg_Roof", fl + H + 0.05, W / 2 + 1.0, D / 2 + 1.05, 1.75)
    b.box((0.4, 0.4, 0.06), (0, 0, z_ridge + 0.27), "roof")
    b.hook(fl + H - 0.05)
    return b.root


def build_azumaya():
    b = Builder("azumaya")
    base = 0.45
    b.box((5.0, 5.0, base), (0, 0, base / 2), "stone")                # stone platform
    for k in range(3):                                               # steps down to the water
        b.box((1.6, 0.42, base - k * 0.15), (0, -2.5 - 0.21 - k * 0.42, (base - k * 0.15) / 2), "stone")
    H = 2.5
    hx = 1.85
    for x in (-hx, hx):
        for y in (-hx, hx):
            b.box((0.4, 0.4, 0.14), (x, y, base + 0.07), "stone")
            b.post(x, y, base + 0.14, base + H, 0.2)
    for s in (-1, 1):
        b.beam((-hx, s * hx, base + H), (hx, s * hx, base + H), 0.18, 0.24)
        b.beam((s * hx, -hx, base + H), (s * hx, hx, base + H), 0.18, 0.24)
        b.beam((-hx, s * hx, base + H - 0.55), (hx, s * hx, base + H - 0.55), 0.1, 0.1)   # nuki tie beams
        b.beam((s * hx, -hx, base + H - 0.55), (s * hx, hx, base + H - 0.55), 0.1, 0.1)
    # benches on three sides + lattice rails below them
    for side in ("back", "left", "right"):
        if side == "back":
            b.box((2 * hx - 0.3, 0.45, 0.06), (0, hx - 0.3, base + 0.45), "timber_l")
        else:
            s = -1 if side == "left" else 1
            b.box((0.45, 2 * hx - 0.3, 0.06), (s * (hx - 0.3), 0, base + 0.45), "timber_l")
    for s in (-1, 1):
        for k in range(9):
            t = -hx + 2 * hx * k / 8
            b.box((0.04, 0.04, 0.6), (s * hx, t, base + 0.3), "timber")
            b.box((0.04, 0.04, 0.6), (t, hx, base + 0.3), "timber")
        b.beam((s * hx, -hx, base + 0.62), (s * hx, hx, base + 0.62), 0.08, 0.06)
    b.beam((-hx, hx, base + 0.62), (hx, hx, base + 0.62), 0.08, 0.06)
    # exposed rafters under the eaves (radiating, thin)
    z_e = base + H + 0.12
    for k in range(28):
        a = 2 * math.pi * k / 28
        d = Vector((math.cos(a), math.sin(a), 0))
        r0 = 0.4; r1 = 2.95 / max(abs(d.x), abs(d.y))
        b.beam(d * r0 + Vector((0, 0, z_e + 1.0)), d * r1 + Vector((0, 0, z_e - 0.02)), 0.07, 0.09)
    # concave pyramid (hogyo) roof: a hip roof with a point ridge, plus hoju finial
    parts, (zt, _, _) = b.hip_roof("SG_Bldg_Roof", z_e, 3.0, 3.0, 0.0, 2.05, t_top=0.985, lift=0.12, profile=1.6)
    b.box((0.5, 0.5, 0.18), (0, 0, zt + 0.05), "roof")
    hoju = bpy.data.meshes.new("SG_Bldg_Hoju"); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.2); bm.to_mesh(hoju); bm.free()
    hoju.materials.append(b.M["metal"])
    o = b._link(bpy.data.objects.new("SG_Bldg_Hoju", hoju)); o.location = (0, 0, zt + 0.38); o.scale = (1, 1, 1.35)
    b.box((0.12, 0.12, 0.3), (0, 0, zt + 0.2), "metal")
    b.light("SG_Bldg_Inner", (0, 0.4, base + 1.7), 35)
    b.hook(base + H + 0.02)
    return b.root


def build_tsuridono():
    b = Builder("tsuridono")
    deck = 1.15
    W, D = 4.6, 4.2
    y0, y1 = -D / 2 - 0.9, D / 2 - 0.6          # the deck reaches forward, out over the water
    for x in (-W / 2, 0, W / 2):
        for y in (y0, (y0 + y1) / 2, y1):
            b.post(x, y, -0.6, deck, 0.2)          # stilts into the pond
    for x in (-W / 2, W / 2):
        b.beam((x, y0, deck - 0.25), (x, y1, deck - 0.25), 0.18, 0.22)
        b.beam((x, y0, 0.25), (x, y1, 0.25), 0.1, 0.1)
    b.box((W + 0.5, y1 - y0 + 0.5, 0.12), (0, (y0 + y1) / 2, deck), "timber_l")
    # koran railing around the deck (open front edge has a lower rail)
    def rail(a, c):
        b.beam((*a, deck + 0.72), (*c, deck + 0.72), 0.09, 0.07)
        b.beam((*a, deck + 0.3), (*c, deck + 0.3), 0.05, 0.05)
        n = int((Vector(c) - Vector(a)).length / 0.55)
        for k in range(n + 1):
            p = Vector(a).lerp(Vector(c), k / max(1, n))
            b.box((0.06, 0.06, 0.72), (p.x, p.y, deck + 0.36), "timber")
    ex, ey0, ey1 = W / 2 + 0.2, y0 - 0.2, y1 + 0.2
    rail((-ex, ey0), (-0.6, ey0)); rail((0.6, ey0), (ex, ey0))     # gap at the front: steps to the water
    rail((-ex, ey0), (-ex, ey1)); rail((ex, ey0), (ex, ey1))
    for k in range(4):
        b.box((1.0, 0.36, 0.08), (0, ey0 - 0.2 - k * 0.36, deck - 0.25 - k * 0.27), "timber_l")
    H = 2.4
    for x in (-W / 2 + 0.3, W / 2 - 0.3):
        for y in (y0 + 0.5, y1 - 0.3):
            b.post(x, y, deck, deck + H, 0.2)
    for y in (y0 + 0.5, y1 - 0.3):
        b.beam((-W / 2 + 0.3, y, deck + H), (W / 2 - 0.3, y, deck + H), 0.18, 0.24)
    for x in (-W / 2 + 0.3, W / 2 - 0.3):
        b.beam((x, y0 + 0.5, deck + H), (x, y1 - 0.3, deck + H), 0.18, 0.24)
    # sudare-like hanging screen at the back, warmly lit from behind
    b.box((W - 0.8, 0.04, 1.3), (0, y1 - 0.35, deck + H - 0.75), "shoji")
    b.light("SG_Bldg_Inner", (0, y1 - 0.9, deck + 1.6), 40)
    yc = (y0 + 0.5 + y1 - 0.3) / 2
    b.parent = b.group("SG_Bldg_RoofGroup", (0, yc, 0))   # the roof sits over the deck's centre
    b.irimoya("SG_Bldg_Roof", deck + H + 0.05, W / 2 + 0.95, (y1 - y0) / 2 + 0.75, 1.65)
    b.parent = b.root
    b.hook(deck + H)
    return b.root


DESIGNS = {"teahouse": build_teahouse, "azumaya": build_azumaya, "tsuridono": build_tsuridono}


def build_moonpavilion():
    """APPROVED HYBRID: the azumaya's open timber frame and concave hogyo roof
    with the tea house's warm shoji as partial screens (back + half of the right
    side), a timber floor on a low stone base and a veranda over the pond."""
    b = Builder("moonpavilion")
    base = 0.32
    b.box((5.3, 5.3, base), (0, 0, base / 2), "stone")                    # low stone base
    fl = base + 0.1
    b.box((5.0, 5.0, 0.1), (0, 0, base + 0.05), "timber_l")               # timber floor
    for k in range(9):                                                    # floorboard seams
        b.box((0.02, 4.9, 0.012), (-2.2 + k * 0.55, 0, fl + 0.001), "timber")
    # veranda (engawa) reaching toward the pond, with rails at its sides and steps
    b.box((3.4, 1.0, 0.09), (0, -2.95, base + 0.04), "timber_l")
    for s in (-1, 1):
        b.post(s * 1.7, -3.4, -0.3, base, 0.12)                           # veranda posts
        b.beam((s * 1.7, -2.5, fl + 0.55), (s * 1.7, -3.42, fl + 0.55), 0.07, 0.06)
        for t in (-2.55, -3.0, -3.4):
            b.box((0.05, 0.05, 0.55), (s * 1.7, t, fl + 0.27), "timber")
    for k in range(3):
        b.box((1.3, 0.32, 0.08), (0, -3.6 - k * 0.32, base - 0.12 - k * 0.12), "timber_l")
    H = 3.0   # tall enough that the hanging project lantern clears the veranda
    hx = 1.95
    corners = [(x, y) for x in (-hx, hx) for y in (-hx, hx)]
    for (x, y) in corners:
        b.box((0.36, 0.36, 0.1), (x, y, fl + 0.05), "stone")
        b.post(x, y, fl + 0.1, fl + H, 0.2)
    for x in (-hx / 3, hx / 3):
        b.post(x, hx, fl, fl + H, 0.13)                                   # back screen posts
    b.post(hx, hx / 3, fl, fl + H, 0.13)                                  # right screen post
    for s in (-1, 1):
        b.beam((-hx, s * hx, fl + H), (hx, s * hx, fl + H), 0.2, 0.26)    # top beams
        b.beam((s * hx, -hx, fl + H), (s * hx, hx, fl + H), 0.2, 0.26)
        b.beam((-hx, s * hx, fl + H - 0.62), (hx, s * hx, fl + H - 0.62), 0.1, 0.1)   # nuki ties
        b.beam((s * hx, -hx, fl + H - 0.62), (s * hx, hx, fl + H - 0.62), 0.1, 0.1)
    # front: a carved head-beam (kashira-nuki) with a gentle arch under the eave
    for k in range(10):
        x0 = -hx + 2 * hx * k / 10; x1 = -hx + 2 * hx * (k + 1) / 10
        z0 = fl + H - 0.32 - 0.12 * math.sin(math.pi * (k / 10)); z1 = fl + H - 0.32 - 0.12 * math.sin(math.pi * ((k + 1) / 10))
        b.beam((x0, -hx, z0), (x1, -hx, z1), 0.09, 0.09)
    # shoji: warm paper with kumiko grid -- the back (3 bays) and the back half of the right side
    def shoji(a, c, panels):
        a, c = Vector(a), Vector(c)
        for k in range(panels):
            p0 = a.lerp(c, (k + 0.03) / panels); p1 = a.lerp(c, (k + 0.97) / panels)
            mid = (p0 + p1) / 2; L = (p1 - p0).length; horiz = abs(c.x - a.x) > abs(c.y - a.y)
            zc = fl + 0.15 + (H - 0.85) / 2; hh = H - 0.85
            b.box((L, 0.03, hh) if horiz else (0.03, L, hh), (mid.x, mid.y, zc), "shoji")
            for r in range(1, 6):
                z = fl + 0.15 + hh * r / 6
                b.box((L, 0.05, 0.022) if horiz else (0.05, L, 0.022), (mid.x, mid.y, z), "timber")
            for r in (1, 2):
                q = p0.lerp(p1, r / 3)
                b.box((0.022, 0.05, hh) if horiz else (0.05, 0.022, hh), (q.x, q.y, zc), "timber")
    shoji((-hx + 0.12, hx), (hx - 0.12, hx), 3)
    shoji((hx, hx / 3 + 0.08), (hx, hx - 0.12), 1)
    b.box((2 * hx, 0.06, 0.18), (0, hx, fl + 0.09), "timber")               # sill under the screens
    b.box((2 * hx, 0.06, 0.12), (0, hx, fl + H - 0.7), "timber")            # head rail above them
    # a low bench along the open left side and a floor lantern (andon) inside
    b.box((0.42, 2.6, 0.06), (-hx + 0.32, 0.1, fl + 0.42), "timber_l")
    for y in (-1.0, 1.1):
        b.box((0.3, 0.06, 0.42), (-hx + 0.32, y, fl + 0.21), "timber")
    b.box((0.26, 0.26, 0.5), (1.2, 1.2, fl + 0.3), "shoji")
    b.box((0.32, 0.32, 0.04), (1.2, 1.2, fl + 0.56), "timber")
    b.light("SG_Bldg_Inner", (0.6, 0.9, fl + 1.5), 45)
    # rafters and the concave pyramid roof with a bronze hoju
    z_e = fl + H + 0.13
    for k in range(32):
        a = 2 * math.pi * k / 32
        d = Vector((math.cos(a), math.sin(a), 0))
        r1 = 3.1 / max(abs(d.x), abs(d.y))
        b.beam(d * 0.4 + Vector((0, 0, z_e + 1.05)), d * r1 + Vector((0, 0, z_e - 0.02)), 0.07, 0.09)
    parts, (zt, _, _) = b.hip_roof("SG_Bldg_Roof", z_e, 3.15, 3.15, 0.0, 2.15, t_top=0.985, lift=0.13, profile=1.6)
    b.box((0.52, 0.52, 0.18), (0, 0, zt + 0.05), "roof")
    hoju = bpy.data.meshes.new("SG_Bldg_Hoju"); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.2); bm.to_mesh(hoju); bm.free()
    hoju.materials.append(b.M["metal"])
    o = b._link(bpy.data.objects.new("SG_Bldg_Hoju", hoju)); o.location = (0, 0, zt + 0.4); o.scale = (1, 1, 1.35)
    b.box((0.12, 0.12, 0.32), (0, 0, zt + 0.2), "metal")
    b.hook(fl + H + 0.02)
    return b.root


DESIGNS["moonpavilion"] = build_moonpavilion
