# Moon Pavilion v2: the approved pavilion (sg_pavilion_final.blend, left untouched)
# plus a moon-viewing platform (tsukimidai) across its front: individual floorboards,
# edge beams, posts into the water, a cross beam per post pair, and a railing on the
# front and west sides (the east side stays open toward the bridge as the entrance).
# Outputs sg_pavilion_v2.blend + public/models/garden/pavilion_v2.glb.
# Run:  blender -b --factory-startup assets/prototypes/sg_pavilion_final.blend --python assets/prototypes/scripts/sg_pavilion_v2.py
import bpy, os
ROOT = os.path.abspath(os.path.join(os.path.dirname(bpy.data.filepath), '..', '..'))
OUT_BLEND = os.path.join(ROOT, 'assets', 'prototypes', 'sg_pavilion_v2.blend')
OUT_GLB = os.path.join(ROOT, 'public', 'models', 'garden', 'pavilion_v2.glb')

mat = {m.name: m for m in bpy.data.materials}
TIMBER, WORN = mat['SG_Bldg_Timber'], mat['SG_Bldg_TimberWorn']
coll = bpy.context.scene.collection
n = [0]

def box(x0, x1, y0, y1, z0, z1, m):
    n[0] += 1
    me = bpy.data.meshes.new(f'SG_Bldg_v2_{n[0]}')
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me.from_pydata(v, [], f)
    me.materials.append(m)
    ob = bpy.data.objects.new(f'SG_Bldg_v2_{n[0]}', me)
    coll.objects.link(ob)
    return ob

# Platform: x -3.0..3.0, y -2.6 (plinth front) .. -4.35, top at z 0.42 (the floor level).
X0, X1, Y0, Y1, TOP = -3.0, 3.0, -2.6, -4.35, 0.42
# floorboards run across (along x), 0.15 wide with 1.2 cm gaps
y = Y0
while y - 0.15 >= Y1 - 1e-6:
    box(X0, X1, y - 0.15, y - 0.012, TOP - 0.05, TOP, WORN)
    y -= 0.162
# edge beams (front, both sides)
box(X0 - 0.06, X1 + 0.06, Y1 - 0.08, Y1 + 0.04, TOP - 0.2, TOP - 0.04, TIMBER)
for xs in (X0, X1):
    box(xs - 0.06, xs + 0.06, Y1 - 0.08, Y0, TOP - 0.2, TOP - 0.04, TIMBER)
# posts into the water + a cross beam joining each pair under the deck
for xp in (-2.9, -1.45, 0.0, 1.45, 2.9):
    box(xp - 0.07, xp + 0.07, Y1 + 0.02 - 0.14, Y1 + 0.02, -0.75, TOP - 0.2, TIMBER)
    box(xp - 0.07, xp + 0.07, Y0 - 0.2, Y0 - 0.06, -0.75, TOP - 0.2, TIMBER)
    box(xp - 0.05, xp + 0.05, Y1 - 0.02, Y0 - 0.06, TOP - 0.32, TOP - 0.2, TIMBER)
# railing: posts, top rail (kasagi) and a mid rail; front + west side; east side open
RH = 0.78
def rail_x(xa, xb, yy):
    box(xa, xb, yy - 0.045, yy + 0.045, TOP + RH - 0.07, TOP + RH, TIMBER)          # top rail
    box(xa, xb, yy - 0.03, yy + 0.03, TOP + 0.36, TOP + 0.41, TIMBER)               # mid rail
def rail_y(ya, yb, xx):
    box(xx - 0.045, xx + 0.045, ya, yb, TOP + RH - 0.07, TOP + RH, TIMBER)
    box(xx - 0.03, xx + 0.03, ya, yb, TOP + 0.36, TOP + 0.41, TIMBER)
yr = Y1 + 0.06
rail_x(X0 + 0.02, X1 - 0.02, yr)
rail_y(yr, Y0 - 0.05, X0 + 0.06)
xp = X0 + 0.06
while xp <= X1 - 0.05:
    box(xp - 0.045, xp + 0.045, yr - 0.045, yr + 0.045, TOP, TOP + RH + 0.04, TIMBER)
    xp += 0.75
for yp in (yr + 0.6, yr + 1.2):
    box(X0 + 0.06 - 0.045, X0 + 0.06 + 0.045, yp - 0.045, yp + 0.045, TOP, TOP + RH + 0.04, TIMBER)
# the east entrance: a short newel post where the railing ends, and two steps down
box(X1 - 0.11, X1 - 0.02, yr - 0.045, yr + 0.045, TOP, TOP + RH + 0.1, TIMBER)
box(X1 + 0.06, X1 + 0.5, Y1 + 0.35, Y0 - 0.25, TOP - 0.2, TOP - 0.12, WORN)
box(X1 + 0.5, X1 + 0.92, Y1 + 0.35, Y0 - 0.25, TOP - 0.38, TOP - 0.3, WORN)

bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, copy=True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', export_apply=True,
                          export_texcoords=False, export_materials='EXPORT', export_yup=True)
print('WROTE', OUT_BLEND, OUT_GLB, 'boxes', n[0])
