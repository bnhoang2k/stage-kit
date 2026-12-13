"""Write the page's tree file: the card copies alone, out of the kit packs' .glb files.

    python3 -B deliver.py            # reads redbud/ and sweetgum/, writes coast_trees.glb

Each pack's .glb holds the full grown trees (the gate's source pieces) and their card copies. The
page draws only the card copies, so this keeps the `*_Cards` pieces and drops the rest. Only the
glTF JSON is rewritten and the buffer is repacked with the views the kept pieces use; every mesh,
image and accessor byte is copied as it is (Draco stays compressed), so the delivered geometry is
the gated geometry. Each kept piece's root is moved to the origin (the pack spaced them along x).
"""

import json
import struct
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PACKS = [("redbud", "coast_redbud"), ("sweetgum", "coast_sweetgum")]
OUT = HERE / "coast_trees.glb"
DRACO = "KHR_draco_mesh_compression"


def read_glb(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    magic, _, _ = struct.unpack("<III", data[:12])
    assert magic == 0x46546C67, f"{path} is not a .glb"
    jlen, jtype = struct.unpack("<II", data[12:20])
    doc = json.loads(data[20:20 + jlen])
    blen, btype = struct.unpack("<II", data[20 + jlen:28 + jlen])
    return doc, data[28 + jlen:28 + jlen + blen]


class Out:
    """The merged document, built by copying what each kept piece uses."""

    def __init__(self) -> None:
        self.doc = {"asset": {"version": "2.0", "generator": "coast trees deliver.py"},
                    "scene": 0, "scenes": [{"name": "CoastTrees", "nodes": []}],
                    "nodes": [], "meshes": [], "materials": [], "textures": [], "images": [],
                    "samplers": [], "accessors": [], "bufferViews": [], "buffers": []}
        self.bin = bytearray()
        self.used_ext: set[str] = set()
        self.req_ext: set[str] = set()

    def view(self, src_doc: dict, src_bin: bytes, i: int, memo: dict) -> int:
        if ("v", i) in memo:
            return memo[("v", i)]
        bv = dict(src_doc["bufferViews"][i])
        chunk = src_bin[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]
        while len(self.bin) % 4:
            self.bin.append(0)
        bv["buffer"], bv["byteOffset"] = 0, len(self.bin)
        self.bin += chunk
        self.doc["bufferViews"].append(bv)
        memo[("v", i)] = len(self.doc["bufferViews"]) - 1
        return memo[("v", i)]

    def accessor(self, src_doc, src_bin, i, memo) -> int:
        if ("a", i) in memo:
            return memo[("a", i)]
        acc = dict(src_doc["accessors"][i])
        if "bufferView" in acc:
            acc["bufferView"] = self.view(src_doc, src_bin, acc["bufferView"], memo)
        self.doc["accessors"].append(acc)
        memo[("a", i)] = len(self.doc["accessors"]) - 1
        return memo[("a", i)]

    def texture(self, src_doc, src_bin, i, memo) -> int:
        if ("t", i) in memo:
            return memo[("t", i)]
        tex = dict(src_doc["textures"][i])
        img = dict(src_doc["images"][tex["source"]])
        if "bufferView" in img:
            img["bufferView"] = self.view(src_doc, src_bin, img["bufferView"], memo)
        self.doc["images"].append(img)
        tex["source"] = len(self.doc["images"]) - 1
        if "sampler" in tex:
            self.doc["samplers"].append(src_doc["samplers"][tex["sampler"]])
            tex["sampler"] = len(self.doc["samplers"]) - 1
        self.doc["textures"].append(tex)
        memo[("t", i)] = len(self.doc["textures"]) - 1
        return memo[("t", i)]

    def material(self, src_doc, src_bin, i, memo) -> int:
        if ("m", i) in memo:
            return memo[("m", i)]
        mat = json.loads(json.dumps(src_doc["materials"][i]))

        def fix(o):
            if isinstance(o, dict):
                for k, v in o.items():
                    if k.endswith("Texture") and isinstance(v, dict) and "index" in v:
                        v["index"] = self.texture(src_doc, src_bin, v["index"], memo)
                    else:
                        fix(v)
            elif isinstance(o, list):
                for v in o:
                    fix(v)
        fix(mat)
        self.doc["materials"].append(mat)
        memo[("m", i)] = len(self.doc["materials"]) - 1
        return memo[("m", i)]

    def mesh(self, src_doc, src_bin, i, memo) -> int:
        mesh = json.loads(json.dumps(src_doc["meshes"][i]))
        for prim in mesh["primitives"]:
            prim["attributes"] = {k: self.accessor(src_doc, src_bin, a, memo)
                                  for k, a in prim["attributes"].items()}
            if "indices" in prim:
                prim["indices"] = self.accessor(src_doc, src_bin, prim["indices"], memo)
            if "material" in prim:
                prim["material"] = self.material(src_doc, src_bin, prim["material"], memo)
            draco = prim.get("extensions", {}).get(DRACO)
            if draco:
                draco["bufferView"] = self.view(src_doc, src_bin, draco["bufferView"], memo)
        self.doc["meshes"].append(mesh)
        return len(self.doc["meshes"]) - 1

    def node(self, src_doc, src_bin, i, memo, root: bool) -> int:
        node = dict(src_doc["nodes"][i])
        if root:
            node.pop("translation", None)
        if "mesh" in node:
            node["mesh"] = self.mesh(src_doc, src_bin, node["mesh"], memo)
        kids = [self.node(src_doc, src_bin, c, memo, False) for c in node.get("children", ())]
        if kids:
            node["children"] = kids
        self.doc["nodes"].append(node)
        return len(self.doc["nodes"]) - 1

    def add_pack(self, path: Path) -> list[str]:
        src_doc, src_bin = read_glb(path)
        self.used_ext |= set(src_doc.get("extensionsUsed", ()))
        self.req_ext |= set(src_doc.get("extensionsRequired", ()))
        memo: dict = {}
        kept = []
        for i in src_doc["scenes"][src_doc.get("scene", 0)]["nodes"]:
            name = src_doc["nodes"][i].get("name", "")
            if name.endswith("_Cards"):
                self.doc["scenes"][0]["nodes"].append(self.node(src_doc, src_bin, i, memo, True))
                kept.append(name)
        return kept

    def write(self, path: Path) -> None:
        for key in [k for k, v in self.doc.items() if v == []]:
            if key not in ("buffers",):
                del self.doc[key]
        if self.used_ext:
            self.doc["extensionsUsed"] = sorted(self.used_ext)
        if self.req_ext:
            self.doc["extensionsRequired"] = sorted(self.req_ext)
        while len(self.bin) % 4:
            self.bin.append(0)
        self.doc["buffers"] = [{"byteLength": len(self.bin)}]
        js = json.dumps(self.doc, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        path.write_bytes(struct.pack("<III", 0x46546C67, 2, total)
                         + struct.pack("<II", len(js), 0x4E4F534A) + js
                         + struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin))


def main() -> None:
    out = Out()
    for folder, pack in PACKS:
        glb = HERE / folder / f"{pack}.glb"
        if not glb.exists():
            sys.exit(f"missing {glb}: run build.py {folder} first")
        print(f"{glb.name}: kept {', '.join(out.add_pack(glb))}")
    out.write(OUT)
    print(f"wrote {OUT.name}: {OUT.stat().st_size / 1e6:.2f} MB")
    report(OUT)


def report(path: Path) -> None:
    """Print each piece's triangles by part, its materials and its images, read back from the
    written file (report-only: no limit)."""
    doc, _ = read_glb(path)
    nodes = doc["nodes"]
    for root in doc["scenes"][0]["nodes"]:
        rows, mats, total = [], set(), 0
        stack = [root]
        while stack:
            n = nodes[stack.pop()]
            stack += n.get("children", [])
            if "mesh" not in n:
                continue
            tris = 0
            for prim in doc["meshes"][n["mesh"]]["primitives"]:
                tris += doc["accessors"][prim["indices"]]["count"] // 3
                m = doc["materials"][prim["material"]]
                tex = m.get("pbrMetallicRoughness", {}).get("baseColorTexture")
                img = (doc["images"][doc["textures"][tex["index"]]["source"]].get("name", "?")
                       if tex else None)
                mats.add(f"{m['name']} (alpha {m.get('alphaMode', 'OPAQUE')}"
                         f"{', doubleSided' if m.get('doubleSided') else ''}"
                         f"{', image ' + img if img else ''})")
            rows.append(f"{n['name'].split('/')[-1]} {tris}")
            total += tris
        print(f"{nodes[root]['name']}: {total} triangles ({', '.join(rows)}); "
              f"materials: {'; '.join(sorted(mats))}")


if __name__ == "__main__":
    main()
