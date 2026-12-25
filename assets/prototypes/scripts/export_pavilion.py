# blender -b --factory-startup --python export_pavilion.py -- <out.glb> <render_dir>
# Builds the approved hybrid moon-viewing pavilion in an empty scene, saves the source
# as assets/prototypes/sg_pavilion_final.blend, exports the GLB, and reports the hook.
import bpy, sys, os, importlib.util
argv = sys.argv[sys.argv.index("--") + 1:]
out = argv[0]
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("sg_buildings", os.path.join(here, "sg_buildings.py"))
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
root = B.DESIGNS["moonpavilion"]()
bpy.context.view_layer.update()
# apply the roof solidify modifiers etc. through export_apply; lights are not exported
hook = next(o for o in bpy.context.scene.objects if o.name.startswith("SG_Bldg_Hook"))
print("HOOK", tuple(round(v, 4) for v in hook.matrix_world.translation))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(here), "sg_pavilion_final.blend"))
for o in bpy.context.scene.objects: o.select_set(o.type in ("MESH", "EMPTY"))
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_apply=True,
                          export_yup=True, export_cameras=False, export_lights=False)
print("OK", os.path.getsize(out))
