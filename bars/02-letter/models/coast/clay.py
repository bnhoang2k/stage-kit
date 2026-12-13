"""A plain grey ("clay") picture of the coast's .glb from the take's camera, to check the composition.

    blender --background --python clay.py -- <glb[,glb...]> <out.png> <t: 26|30|34> [samples]

Cycles on the CPU. The camera is route.ts lateCamera(t), vertical field of
view 38 degrees (set.ts), 1100 x 689 as the take's stills, near 0.05 and far 140 (coast.ts). Light: an even grey
sky and a low sun from the side, stand-ins only. Two flat dark planes stand in for the page's water: the sea and
the brook at SEA_Y (-10.6); a flat grey plane at the meadow's bank height stands in for the ground. None is part
of any pack.
"""

import math
import sys

import bpy
from mathutils import Vector

CAMERA = {  # coast units, from coast/SIZES.md (route.ts lateCamera, read with Node)
    26: ((-2.6000, -10.0500, -44.6000), (-2.6000, -10.4500, -48.0000)),
    30: ((-2.5610, -9.9563, -68.1558), (-2.8998, -10.3116, -77.9640)),
    34: ((3.6250, -9.2813, -90.2250), (3.7521, -9.8479, -83.0875)),
    # not a take camera: a close look at the front eaves and the downpipe (to check the build by eye)
    99: ((9.5, -1.5, -88.0), (8.0, -3.6, -81.2)),
}
SEA_Y = -10.6


def B(x, y, z):
    return Vector((x, -z, y))


def plane(x0, x1, z0, z1, y, colour, rough):
    bpy.ops.mesh.primitive_plane_add(size=1, location=B((x0 + x1) / 2, y, (z0 + z1) / 2))
    p = bpy.context.active_object
    p.scale = (x1 - x0, z1 - z0, 1)
    m = bpy.data.materials.new("Stand")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*colour, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = rough
    p.data.materials.append(m)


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
    plane(-60, 60, -160, -73.0, SEA_Y, (0.05, 0.05, 0.05), 0.15)       # the sea
    plane(-5.3, 0.1, -73.0, -40.0, SEA_Y, (0.05, 0.05, 0.05), 0.15)    # the brook
    plane(-40, -5.3, -73.0, -40.0, -9.6, (0.35, 0.35, 0.35), 0.9)      # the west bank (code ground about -9.6)
    plane(0.1, 40, -73.1, -40.0, -9.6, (0.35, 0.35, 0.35), 0.9)        # the east bank, behind the quay

    scene = bpy.context.scene
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.6, 0.62, 0.65, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    scene.world = world
    sun = bpy.data.objects.new("Key", bpy.data.lights.new("Key", "SUN"))
    sun.data.energy = 2.0
    sun.data.angle = math.radians(5)
    sun.rotation_euler = (math.radians(60), 0, math.radians(120))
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
