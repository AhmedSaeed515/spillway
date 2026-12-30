// Static batching: the town is built out of hundreds of little meshes that never
// move. Fold them into one mesh per material so the GPU is not asked for a draw
// call per barrel. Anything that animates keeps its own mesh: the batcher only
// touches meshes that share a parent with at least one sibling using an
// equivalent material, and it never touches skinned meshes, sprites, lines or
// transparent materials.
import * as THREE from '../vendor/three.module.min.js';

// two materials count as equivalent when swapping one for the other changes
// nothing about how they draw
function matKey(m) {
  if (!m || Array.isArray(m) || m.transparent) return null;
  if (m.alphaTest > 0 || m.alphaMap || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
  const parts = [
    m.type,
    m.color ? m.color.getHexString() : '',
    m.map ? m.map.uuid : '',
    m.side, m.flatShading ? 1 : 0, m.vertexColors ? 1 : 0,
    m.blending, m.depthWrite ? 1 : 0, m.toneMapped ? 1 : 0,
  ];
  if (m.isMeshStandardMaterial) {
    parts.push(m.roughness, m.metalness, m.emissive ? m.emissive.getHexString() : '', m.emissiveIntensity, m.envMapIntensity);
  }
  if (m.isMeshBasicMaterial && m.map) parts.push(m.map.repeat.x, m.map.repeat.y, m.map.offset.x, m.map.offset.y);
  return parts.join('|');
}

function batchable(o) {
  if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || o.isSprite || o.isLine || o.isPoints) return false;
  if (!o.parent || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return false;
  if (o.userData && (o.userData.noBatch || o.userData.dynamic)) return false;
  if (o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) return false;
  if (!matKey(o.material)) return false;
  return true;
}

// merge non-indexed geometries that all carry the same attribute set
function mergeGeos(geos) {
  let n = 0;
  let anyUv = false, anyCol = false, anyNor = false;
  for (const g of geos) {
    n += g.attributes.position.count;
    if (g.attributes.uv) anyUv = true;
    if (g.attributes.color) anyCol = true;
    if (g.attributes.normal) anyNor = true;
  }
  const pos = new Float32Array(n * 3);
  const nor = anyNor ? new Float32Array(n * 3) : null;
  const uv = anyUv ? new Float32Array(n * 2) : null;
  const col = anyCol ? new Float32Array(n * 3) : null;
  let at = 0;
  for (const g of geos) {
    const p = g.attributes.position, nn = g.attributes.normal, u = g.attributes.uv, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const k = at + i;
      pos[k * 3] = p.getX(i); pos[k * 3 + 1] = p.getY(i); pos[k * 3 + 2] = p.getZ(i);
      if (nor) {
        if (nn) { nor[k * 3] = nn.getX(i); nor[k * 3 + 1] = nn.getY(i); nor[k * 3 + 2] = nn.getZ(i); }
        else nor[k * 3 + 1] = 1;
      }
      if (uv) { if (u) { uv[k * 2] = u.getX(i); uv[k * 2 + 1] = u.getY(i); } }
      if (col) {
        if (c) { col[k * 3] = c.getX(i); col[k * 3 + 1] = c.getY(i); col[k * 3 + 2] = c.getZ(i); }
        else { col[k * 3] = 1; col[k * 3 + 1] = 1; col[k * 3 + 2] = 1; }
      }
    }
    at += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (nor) out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

// Fold static meshes in `root` into one mesh per material. Returns what it did.
export function batchStatic(root) {
  root.updateMatrixWorld(true);
  const byParent = new Map();
  let before = 0;
  root.traverse((o) => {
    if (o.isMesh) before++;
    if (!batchable(o)) return;
    let map = byParent.get(o.parent);
    if (!map) { map = new Map(); byParent.set(o.parent, map); }
    const k = matKey(o.material);
    let arr = map.get(k);
    if (!arr) { arr = []; map.set(k, arr); }
    arr.push(o);
  });

  const inv = new THREE.Matrix4();
  let folded = 0;
  for (const [parent, map] of byParent) {
    for (const list of map.values()) {
      if (list.length < 2) continue;
      inv.copy(parent.matrixWorld).invert();
      const geos = [];
      let cast = false, recv = false;
      for (const o of list) {
        const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        const lm = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
        src.applyMatrix4(lm);
        geos.push(src);
        cast = cast || o.castShadow;
        recv = recv || o.receiveShadow;
      }
      const geo = mergeGeos(geos);
      for (const g of geos) g.dispose();
      const mesh = new THREE.Mesh(geo, list[0].material);
      mesh.castShadow = cast;
      mesh.receiveShadow = recv;
      mesh.name = 'batched:' + list[0].material.type;
      parent.add(mesh);
      for (const o of list) {
        parent.remove(o);
        o.geometry.dispose();
        folded++;
      }
    }
  }
  let after = 0;
  root.traverse((o) => { if (o.isMesh) after++; });
  return { before, after, folded };
}
