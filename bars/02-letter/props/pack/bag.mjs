// Decimate Poly Haven's trashbag (CC0, Benny Weimer) to about 600 triangles and write a small glb with a 512 px diffuse and a 256 px normal map.
// Run from inside the repo (three resolves from its node_modules). Usage: node bag.mjs <trashbag dir> <out.glb> <diff512.jpg> <nor256.jpg> <targetTris>
import * as THREE from 'three';
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';
import { readFileSync, writeFileSync } from 'node:fs';
const [dir, out, diff, nor, target] = process.argv.slice(2);
const g = JSON.parse(readFileSync(dir + '/trashbag_1k.gltf', 'utf8'));
const bin = readFileSync(dir + '/trashbag.bin');
const acc = (i) => { const a = g.accessors[i], v = g.bufferViews[a.bufferView]; const n = { VEC3: 3, VEC2: 2, SCALAR: 1 }[a.type];
  const off = (v.byteOffset ?? 0) + (a.byteOffset ?? 0); const C = a.componentType === 5126 ? Float32Array : a.componentType === 5123 ? Uint16Array : Uint32Array;
  return new C(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + a.count * n * C.BYTES_PER_ELEMENT)); };
const pr = g.meshes[0].primitives[0];
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(acc(pr.attributes.POSITION), 3));
geo.setAttribute('normal', new THREE.BufferAttribute(acc(pr.attributes.NORMAL), 3));
geo.setAttribute('uv', new THREE.BufferAttribute(acc(pr.attributes.TEXCOORD_0), 2));
geo.setIndex(new THREE.BufferAttribute(acc(pr.indices), 1));
console.log('source tris', geo.index.count / 3, 'verts', geo.attributes.position.count);
// Bisect the vertex count to remove so the result lands near the target.
const mod = new SimplifyModifier();
let lo = 0, hi = geo.attributes.position.count, best = null;
for (let k = 0; k < 14; k++) {
  const mid = Math.floor((lo + hi) / 2); const s = mod.modify(geo, mid); const tris = (s.index ? s.index.count : s.attributes.position.count) / 3;
  if (tris > +target) lo = mid; else { hi = mid; best = s; }
}
const s = best; const tris = (s.index ? s.index.count : s.attributes.position.count) / 3;
console.log('decimated tris', tris, 'verts', s.attributes.position.count);
s.computeBoundingBox(); console.log('bbox', s.boundingBox.min, s.boundingBox.max);
// glb
const pos = new Float32Array(s.attributes.position.array), nrm = new Float32Array(s.attributes.normal.array), uv = new Float32Array(s.attributes.uv.array);
const idx = s.index ? new Uint16Array(s.index.array) : new Uint16Array([...Array(pos.length / 3).keys()]);
const imgs = [readFileSync(diff), readFileSync(nor)];
const parts = [pos, nrm, uv, idx, ...imgs].map((a) => Buffer.from(a.buffer ?? a, a.byteOffset ?? 0, a.byteLength ?? a.length));
const views = []; let off = 0; const chunks = [];
for (const p of parts) { const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } views.push({ buffer: 0, byteOffset: off, byteLength: p.length }); chunks.push(p); off += p.length; }
const padE = (4 - (off % 4)) % 4; if (padE) { chunks.push(Buffer.alloc(padE)); off += padE; }
const bb = s.boundingBox;
const json = {
  asset: { version: '2.0', generator: 'stage-kit bar 02 bag.mjs', copyright: 'Trashbag by Benny Weimer, Poly Haven, CC0 (https://polyhaven.com/a/trashbag)' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Trashbag' }],
  meshes: [{ name: 'Trashbag', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
  materials: [{ name: 'BinBag', doubleSided: false, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.4 }, normalTexture: { index: 1 } }],
  textures: [{ source: 0, sampler: 0 }, { source: 1, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  images: [{ bufferView: 4, mimeType: 'image/jpeg', name: 'trashbag_diff_512' }, { bufferView: 5, mimeType: 'image/jpeg', name: 'trashbag_nor_gl_256' }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: bb.min.toArray(), max: bb.max.toArray() },
    { bufferView: 1, componentType: 5126, count: nrm.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count: uv.length / 2, type: 'VEC2' },
    { bufferView: 3, componentType: 5123, count: idx.length, type: 'SCALAR' },
  ],
  bufferViews: views.map((v, i) => (i < 3 ? { ...v, target: 34962 } : i === 3 ? { ...v, target: 34963 } : v)),
  buffers: [{ byteLength: off }],
};
let js = Buffer.from(JSON.stringify(json)); const jp = (4 - (js.length % 4)) % 4; js = Buffer.concat([js, Buffer.alloc(jp, 0x20)]);
const binb = Buffer.concat(chunks);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binb.length, 8);
const c0 = Buffer.alloc(8); c0.writeUInt32LE(js.length, 0); c0.writeUInt32LE(0x4e4f534a, 4);
const c1 = Buffer.alloc(8); c1.writeUInt32LE(binb.length, 0); c1.writeUInt32LE(0x004e4942, 4);
writeFileSync(out, Buffer.concat([head, c0, js, c1, binb]));
console.log('wrote', out, 12 + 8 + js.length + 8 + binb.length, 'bytes');
