// Minimal GLB reader for the weapon meshes: one primitive, positions, uvs and
// one base-colour texture. The rifle ships as a single textured mesh; the
// shotgun has no uvs and no texture, so it takes a plain metal material.
import * as THREE from '../vendor/three.module.min.js';

function readChunks(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
  let off = 12, json = null, bin = null;
  while (off < dv.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    const body = new Uint8Array(buf, off + 8, len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(body));
    else if (type === 0x004e4942) bin = body;
    off += 8 + len;
  }
  return { json, bin };
}

function accessor(json, bin, index) {
  const a = json.accessors[index];
  const bv = json.bufferViews[a.bufferView];
  const start = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const Ctor = a.componentType === 5125 ? Uint32Array : a.componentType === 5123 ? Uint16Array : Float32Array;
  const bytes = Ctor.BYTES_PER_ELEMENT;
  return new Ctor(bin.buffer.slice(bin.byteOffset + start, bin.byteOffset + start + a.count * comps * bytes));
}

const cache = new Map();

export function loadGLBMesh(url, opts = {}) {
  const key = url + JSON.stringify(opts);
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + ' ' + res.status);
    const buf = await res.arrayBuffer();
    const { json, bin } = readChunks(buf);
    const prim = json.meshes[0].primitives[0];
    const pos = accessor(json, bin, prim.attributes.POSITION);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (prim.attributes.TEXCOORD_0 !== undefined) {
      geo.setAttribute('uv', new THREE.BufferAttribute(accessor(json, bin, prim.attributes.TEXCOORD_0), 2));
    }
    if (prim.attributes.NORMAL !== undefined) {
      geo.setAttribute('normal', new THREE.BufferAttribute(accessor(json, bin, prim.attributes.NORMAL), 3));
    }
    if (prim.indices !== undefined) geo.setIndex(new THREE.BufferAttribute(accessor(json, bin, prim.indices), 1));
    if (prim.attributes.NORMAL === undefined) geo.computeVertexNormals();
    geo.computeBoundingBox();

    let map = null;
    const matDef = json.materials && json.materials[prim.material || 0];
    const texIndex = matDef && matDef.pbrMetallicRoughness && matDef.pbrMetallicRoughness.baseColorTexture;
    if (texIndex && texIndex.index !== undefined) {
      const tex = json.textures[texIndex.index];
      const img = json.images[tex.source];
      const bv = json.bufferViews[img.bufferView];
      const start = bv.byteOffset || 0;
      const bytes = bin.slice(start, start + bv.byteLength);
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: img.mimeType || 'image/png' }));
      map = await new Promise((res2, rej) => new THREE.TextureLoader().load(blobUrl, res2, undefined, rej));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
    }
    const mat = new THREE.MeshStandardMaterial({
      map, color: map ? 0xffffff : (opts.color || 0x8a949c),
      roughness: opts.roughness !== undefined ? opts.roughness : 0.72,
      metalness: opts.metalness !== undefined ? opts.metalness : 0.25,
    });
    return { geo, mat };
  })();
  cache.set(key, p);
  return p;
}

// a mounted copy: shared geometry and material, own transform
export async function weaponProp(url, opts = {}) {
  const { geo, mat } = await loadGLBMesh(url, opts);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  const s = opts.scale !== undefined ? opts.scale : 1;
  mesh.scale.setScalar(s);
  mesh.rotation.set(opts.rx || 0, opts.ry || 0, opts.rz || 0);
  const p = opts.pos || [0, 0, 0];
  mesh.position.set(p[0], p[1], p[2]);
  mesh.frustumCulled = false;
  return mesh;
}
