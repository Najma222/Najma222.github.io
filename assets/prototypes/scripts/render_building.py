# blender -b sg_garden_prototype.blend --python render_building.py -- <design> <out_dir>
# Opens the garden_v5 scene (never saved back), swaps the pavilion for one of the
# building prototypes, saves the result as a NEW file sg_building_<design>.blend
# and renders: the garden_v5 composition, and a closer three-quarter view.
import bpy, sys, os, math, importlib.util
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
design, out_dir = argv[0], argv[1]
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("sg_buildings", os.path.join(here, "sg_buildings.py"))
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)

scn = bpy.context.scene
CENTER = Vector((8.5, 17.0, 0.22))   # the old pavilion's footprint on SG_Island
for o in [o for o in scn.objects if o.name.startswith("SG_Pav")]:
    bpy.data.objects.remove(o, do_unlink=True)

root = B.DESIGNS[design]()
root.location = CENTER
bpy.context.view_layer.update()
hook = next(o for o in scn.objects if o.name.startswith("SG_Bldg_Hook"))
hw = hook.matrix_world.translation
# The garden's pavilion lantern (SG_LanternB + its light + cord) hangs from the new hook.
for name in ("SG_LanternB", "SG_Light_SG_LanternB", "SG_Cord_SG_LanternB"):
    o = bpy.data.objects.get(name)
    if o:
        dz = o.location.z - 2.38
        o.location = (hw.x, hw.y, hw.z - 0.78 + dz)

blend = os.path.join(os.path.dirname(here), f"sg_building_{design}.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend, copy=True)   # a copy: the garden file is untouched

scn.eevee.taa_render_samples = 32
scn.render.resolution_x, scn.render.resolution_y = 960, 540
scn.render.filepath = os.path.join(out_dir, f"building_{design}_garden_view.png")
bpy.ops.render.render(write_still=True)

cam = bpy.data.objects.new("SG_CloseCam_B", bpy.data.cameras.new("SG_CloseCam_B"))
scn.collection.objects.link(cam)
cam.data.lens = 32
cam.location = CENTER + Vector((-7.5, -9.5, 2.4))
d = (CENTER + Vector((0, 0, 2.2))) - cam.location
cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
scn.camera = cam
scn.render.filepath = os.path.join(out_dir, f"building_{design}_close.png")
bpy.ops.render.render(write_still=True)
print("OK", design, blend)
