"""A plain grey ("clay") picture of the coast's kit packs over the height field, from the take's camera.

    blender --background --python bank_clay.py -- <glb[,glb...]> <out.png> <t: 24|25|26|27|28|30> [samples]

As clay.py, with the land drawn as the page draws it under the look: kitcoast.ts shoreGround(x, z) on the same 0.5-unit
grid (a plain grey surface, the grass and its scan left out), and the brook and the sea as one flat dark plane at SEA_Y. Cycles on the
CPU. 1100 x 689, vertical field of view 38 degrees, near 0.05 and far 140.
"""

import math
import sys

import bpy
import bmesh
from mathutils import Vector

CAMERA = {  # coast units (route.ts lateCamera, read with Node; coast/SIZES.md section 3)
    24: ((-2.6000, -9.9991, -38.5277), (-2.6000, -10.2105, -41.3649)),
    25: ((-2.6000, -10.1500, -41.4000), (-2.6000, -10.3500, -44.0000)),
    26: ((-2.6000, -10.0500, -44.6000), (-2.6000, -10.4500, -48.0000)),
    27: ((-2.5363, -9.9744, -48.9600), (-2.5926, -10.4263, -53.3704)),
    28: ((-2.4551, -9.9426, -54.3663), (-2.6169, -10.3671, -59.9959)),
    30: ((-2.5610, -9.9563, -68.1558), (-2.8998, -10.3116, -77.9640)),
}
SEA_Y, LANE_X = -10.6, -2.6


def B(x, y, z):
    return Vector((x, -z, y))


def ground(x, z):
    off = abs(x - LANE_X)
    bank = min(max((off - 2.0) / 2.0, 0.0), 1.0)
    b = bank * bank * (3 - 2 * bank)
    h = -10.85 + b * (1.25 + 0.5 * math.sin(x * 0.21 + 1) * math.sin(z * 0.17) * min(off / 10, 1))
    shore = min(max((-70 - z) / 9, 0.0), 1.0)
    s = shore * shore * (3 - 2 * shore)
    h = h + (-10.5 - 0.12 * max(-74 - z, 0) - h) * s
    # kitcoast.ts shoreGround: the beach's wander under the look
    return h + s * (0.11 * math.sin(x * 0.53 + 1.3) + 0.07 * math.sin(x * 1.37 + z * 0.4 + 0.2)
                    + 0.04 * math.sin(x * 3.1 - z * 1.1))


def material(name, colour, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*colour, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = rough
    return m


def land():
    """coast.ts: PlaneGeometry(90, 70, 180, 140) at (LANE_X + 5, -76), heights from ground()."""
    bm = bmesh.new()
    nx, nz = 180, 140
    x0, z0 = LANE_X + 5 - 45, -76 - 35
    vs = [[bm.verts.new(B(x0 + i * 0.5, ground(x0 + i * 0.5, z0 + j * 0.5), z0 + j * 0.5)) for i in range(nx + 1)]
          for j in range(nz + 1)]
    for j in range(nz):
        for i in range(nx):
            a, b, c, d = vs[j][i], vs[j + 1][i], vs[j + 1][i + 1], vs[j][i + 1]
            bm.faces.new((a, d, b))
            bm.faces.new((b, d, c))
    me = bpy.data.meshes.new("Land")
    bm.to_mesh(me)
    ob = bpy.data.objects.new("Land", me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(material("LandClay", (0.42, 0.42, 0.42), 0.9))


def water():
    bpy.ops.mesh.primitive_plane_add(size=1, location=B(0, SEA_Y, -100))
    p = bpy.context.active_object
    p.scale = (240, 240, 1)
    p.data.materials.append(material("Water", (0.05, 0.05, 0.05), 0.12))


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    glbs, out, t = argv[0].split(","), argv[1], int(argv[2])
    samples = int(argv[3]) if len(argv) > 3 else 32
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for glb in glbs:
        bpy.ops.import_scene.gltf(filepath=glb)
    clay = material("Clay", (0.5, 0.5, 0.5), 0.8)
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            ob.data.materials.clear()
            ob.data.materials.append(clay)
    land()
    water()
    scene = bpy.context.scene
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.6, 0.62, 0.65, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    scene.world = world
    sun = bpy.data.objects.new("Key", bpy.data.lights.new("Key", "SUN"))
    sun.data.energy = 2.5
    sun.data.angle = math.radians(5)
    sun.rotation_euler = (math.radians(62), 0, math.radians(110))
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
