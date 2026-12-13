"""A plain grey ("clay") picture of a lane .glb from the take's camera, to check the composition.

    blender --background --python clay.py -- <glb[,glb...]> <out.png> <t: 19|20|21> [samples]

Cycles on the CPU. The camera is route.ts lateCamera(t), vertical field of
view 38 degrees (set.ts), 1100 x 689 as the take's stills. Light: an even grey sky and a soft key from the
lane's open end, stand-ins only. A flat dark plane at the water's level (town y -8.9) stands in for the
page's water; it is not part of any pack.
"""

import math
import sys

import bpy
from mathutils import Vector

CAMERA = {  # town units, from lane/SIZES.md (route.ts lateCamera, read with Node)
    19: ((-2.5674, -8.5159, -27.9364), (-2.5984, -8.8453, -29.9997)),
    20: ((-2.6037, -8.5683, -29.3503), (-2.6000, -8.8558, -31.6089)),
    21: ((-2.6000, -8.6213, -31.0308), (-2.6000, -8.8622, -33.5201)),
}


def B(x, y, z):
    return Vector((x, -z, y))


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    glbs, out, t = argv[0].split(","), argv[1], int(argv[2])
    samples = int(argv[3]) if len(argv) > 3 else 32
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for glb in glbs:
        bpy.ops.import_scene.gltf(filepath=glb)
    clay = bpy.data.materials.new("Clay")
    clay.use_nodes = True
    clay.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.5, 0.5, 0.5, 1)
    clay.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.8
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            ob.data.materials.clear()
            ob.data.materials.append(clay)
    # the water's stand-in
    bpy.ops.mesh.primitive_plane_add(size=1, location=B(-2.6, -8.9, -24.0))
    w = bpy.context.active_object
    w.scale = (0.7, 20.0, 1)
    wm = bpy.data.materials.new("Water")
    wm.use_nodes = True
    wm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.05, 0.05, 0.05, 1)
    wm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.15
    w.data.materials.append(wm)

    scene = bpy.context.scene
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.6, 0.62, 0.65, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    scene.world = world
    sun = bpy.data.objects.new("Key", bpy.data.lights.new("Key", "SUN"))
    sun.data.energy = 1.5
    sun.data.angle = math.radians(20)
    sun.rotation_euler = (math.radians(55), 0, math.radians(200))
    scene.collection.objects.link(sun)

    eye, look = CAMERA[t]
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    cam.location = B(*eye)
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (B(*look) - B(*eye)).to_track_quat("-Z", "Y")
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle_y = math.radians(38)
    cam.data.clip_start, cam.data.clip_end = 0.05, 140
    scene.collection.objects.link(cam)
    scene.camera = cam

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1100, 689
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)


main()
