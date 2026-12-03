"""Turn a kit pack's .glb into the page's .glb: readable node names, a few group nodes and the empty
`LetterLand`. Only the glTF JSON changes; the mesh bytes are copied as they are, so the delivered
geometry is the gated geometry."""

import json
import struct
from pathlib import Path

GROUPS = {  # pack: {group node: prefix of the kit part names it gathers}
    "hall": {"Casing": "casing_", "Jamb": "jamb_", "Stop": "stop_", "Baseboard": "baseboard_",
             "Hinges": "hinge_"},
    "study": {},
    "window": {"SashLower": "lower_", "SashUpper": "upper_"},
    "things": {},
}
NAMES = {  # kit node: page node, where the plain rule (CamelCase of the part) is not wanted
    "Doorway/base_wall": "Wall", "Window/base_wall": "WindowWall", "Lamp/base": "LampBase", "Desk/top": "DeskTop",
}


def camel(part: str) -> str:
    return "".join(w.capitalize() for w in part.split("_"))


def deliver(pack: str, src: Path, pack_json: Path, dst: Path) -> list[str]:
    data = src.read_bytes()
    size = struct.unpack("<I", data[12:16])[0]
    doc, rest = json.loads(data[20:20 + size]), data[20 + size:]
    nodes, scene = doc["nodes"], doc["scenes"][doc.get("scene", 0)]
    parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", ())}
    for i, n in enumerate(nodes):
        if "mesh" not in n:
            continue
        kit = n["name"]
        n["name"] = NAMES.get(kit) or camel(kit.split("/")[-1])
        doc["meshes"][n["mesh"]]["name"] = n["name"]
        n["extras"] = {"kit": kit}
        for group, prefix in GROUPS[pack].items():
            if kit not in NAMES and kit.split("/")[-1].startswith(prefix):
                root = nodes[parent[i]]
                at = next((c for c in root["children"] if nodes[c]["name"] == group), None)
                if at is None:
                    nodes.append({"name": group, "children": []})
                    at = len(nodes) - 1
                    root["children"].append(at)
                root["children"].remove(i)
                nodes[at]["children"].append(i)
    if pack == "study":
        mounts = json.loads(pack_json.read_text())["pieces"]["Desk"]["mounts"]
        point = next(m["point"] for m in mounts if m["id"] == "letter_land")
        nodes.append({"name": "LetterLand", "translation": point})
        scene["nodes"].append(len(nodes) - 1)
    names = [n["name"] for n in nodes]
    if len(set(names)) != len(names):
        raise ValueError(f"node names repeat: {sorted(n for n in names if names.count(n) > 1)}")
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    body = struct.pack("<I4s", len(text), b"JSON") + text + rest
    dst.write_bytes(data[:8] + struct.pack("<I", 12 + len(body)) + body)

    lines = []

    def walk(i, depth):
        lines.append("  " * depth + nodes[i]["name"] + ("" if "mesh" in nodes[i] else " (empty)"))
        for c in nodes[i].get("children", ()):
            walk(c, depth + 1)

    for i in scene["nodes"]:
        walk(i, 0)
    return lines
