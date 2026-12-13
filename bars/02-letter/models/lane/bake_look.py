# Usage: Blender --background --factory-startup --python bake_look.py -- <scene>/bake stage.json <out dir>
# A stand-in for `model-kit bake --compare`, which needs Playwright.

# Render the baked lane at the stage cameras: each surface shows base colour x sky light map x pi.
# Emission only, so the picture is exactly what the bake gives a page (no live light).
import bpy, json, sys, math
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]
bake_dir, stage_path, out_dir = argv
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f"{bake_dir}/lane.glb")
info = json.load(open(f"{bake_dir}/bake.json"))
stage = json.load(open(stage_path))
sky = bpy.data.images.load(f"{bake_dir}/sky.exr"); sky.colorspace_settings.name = "Non-Color"
mats = set()
for ob in bpy.data.objects:
    if ob.type != "MESH": continue
    uvs = ob.data.uv_layers
    if len(uvs) < 2: continue
    for slot in ob.material_slots:
        if slot.material: mats.add((slot.material.name, uvs[1].name))
for name, uvname in mats:
    m = bpy.data.materials[name]; nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    base = list(bsdf.inputs["Base Color"].default_value) if bsdf else [0.5, 0.5, 0.5, 1]
    for n in list(nt.nodes): nt.nodes.remove(n)
    o = nt.nodes.new("ShaderNodeOutputMaterial"); e = nt.nodes.new("ShaderNodeEmission")
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = sky; t.interpolation = "Linear"
    uv = nt.nodes.new("ShaderNodeUVMap"); uv.uv_map = uvname
    mul = nt.nodes.new("ShaderNodeVectorMath"); mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = (base[0] * math.pi, base[1] * math.pi, base[2] * math.pi)
    nt.links.new(uv.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], mul.inputs[0])
    nt.links.new(mul.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0])
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 4
sc.cycles.max_bounces = 0
sc.world = bpy.data.worlds.new("w"); sc.world.color = (0.55, 0.6, 0.68)
sc.view_settings.view_transform = "AgX"
sc.render.resolution_x = 1100; sc.render.resolution_y = 688
for cid, cam in stage["cameras"].items():
    cd = bpy.data.cameras.new(cid); cd.sensor_fit = "VERTICAL"; cd.angle_y = math.radians(cam["fov_deg"])
    cd.clip_start = 0.05; cd.clip_end = 200
    co = bpy.data.objects.new(cid, cd); sc.collection.objects.link(co)
    # glTF frame (y up) to Blender (z up): (x, y, z) -> (x, -z, y)
    p = Vector((cam["position"][0], -cam["position"][2], cam["position"][1]))
    t = Vector((cam["target"][0], -cam["target"][2], cam["target"][1]))
    co.location = p; co.rotation_euler = (t - p).to_track_quat("-Z", "Y").to_euler()
    sc.camera = co; sc.render.filepath = f"{out_dir}/look_{cid}.png"
    bpy.ops.render.render(write_still=True)
print("LOOK done", len(mats), "materials")
