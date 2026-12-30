// The winged soldier he sent as a single static mesh: one shell, POSITION only,
// no UVs, no rig. We weld it, light it, and colour it by position.
import * as THREE from '../vendor/three.module.min.js';
import { skinGeometry } from './rig.js';

export const BODY_URL = 'assets/body.glb';

// --- minimal GLB reader: one primitive, POSITION + uint16/uint32 indices
export function parseGLB(buf) {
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
  const prim = json.meshes[0].primitives[0];
  const acc = json.accessors[prim.attributes.POSITION];
  const bv = json.bufferViews[acc.bufferView];
  const start = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const positions = new Float32Array(bin.buffer.slice(bin.byteOffset + start, bin.byteOffset + start + acc.count * 12));
  let indices = null;
  if (prim.indices !== undefined) {
    const ia = json.accessors[prim.indices], ibv = json.bufferViews[ia.bufferView];
    const istart = (ibv.byteOffset || 0) + (ia.byteOffset || 0);
    indices = ia.componentType === 5125
      ? new Uint32Array(bin.buffer.slice(bin.byteOffset + istart, bin.byteOffset + istart + ia.count * 4))
      : new Uint16Array(bin.buffer.slice(bin.byteOffset + istart, bin.byteOffset + istart + ia.count * 2));
  }
  return { positions, indices, count: acc.count };
}

// drop the generator's junk: two fragments of five and six vertices near the chest
function dropSpecks(positions, indices, minVerts = 30) {
  const n = positions.length / 3;
  const par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let t = 0; t < indices.length; t += 3) {
    const a = find(indices[t]), b = find(indices[t + 1]), c = find(indices[t + 2]);
    par[a] = b; par[b] = c;
  }
  const size = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); size.set(r, (size.get(r) || 0) + 1); }
  const keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) keep[i] = size.get(find(i)) >= minVerts ? 1 : 0;
  const out = [];
  for (let t = 0; t < indices.length; t += 3) {
    if (keep[indices[t]] && keep[indices[t + 1]] && keep[indices[t + 2]]) out.push(indices[t], indices[t + 1], indices[t + 2]);
  }
  if (out.length === indices.length) return { positions, indices };
  // compact the vertex buffer to just the kept triangles
  const remap = new Map(), pos = [];
  const idx = new Uint32Array(out.length);
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    let id = remap.get(v);
    if (id === undefined) { id = pos.length / 3; remap.set(v, id); pos.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]); }
    idx[i] = id;
  }
  return { positions: new Float32Array(pos), indices: idx };
}

// weld coincident vertices so shading is smooth inside a shell and hard between shells
function weld(positions, indices) {
  const map = new Map(), remap = new Uint32Array(positions.length / 3), out = [];
  for (let i = 0; i < positions.length / 3; i++) {
    const k = Math.round(positions[i * 3] * 1e4) + '_' + Math.round(positions[i * 3 + 1] * 1e4) + '_' + Math.round(positions[i * 3 + 2] * 1e4);
    let id = map.get(k);
    if (id === undefined) {
      id = out.length / 3; map.set(k, id);
      out.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
    }
    remap[i] = id;
  }
  const idx = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) idx[i] = remap[indices[i]];
  return { positions: new Float32Array(out), indices: idx };
}

// colour ramps live here so the whole look is in one place
const PAL = {
  plate: new THREE.Color(0x1b8496),      // his player concept plate
  plateDark: new THREE.Color(0x0a3f49),
  cloth: new THREE.Color(0x8fb2b6),      // wing membrane, much lighter than the plate
  clothLight: new THREE.Color(0xc2d8d8),
  metal: new THREE.Color(0x333a41),      // rifle, spars: dark steel, not teal
  dark: new THREE.Color(0x0a1013),       // under-suit
  visor: new THREE.Color(0xd8fbff),
};

// boots at y=0, 1.8 m to the top of the head (wings go higher, that is fine)
export const BODY_SCALE = 0.994;

export function buildBody(glb, team) {
  let { positions, indices } = weld(glb.positions, glb.indices);
  ({ positions, indices } = dropSpecks(positions, indices));
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] *= BODY_SCALE;
    positions[i + 1] = (positions[i + 1] + 1.0) * BODY_SCALE;
    positions[i + 2] *= BODY_SCALE;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.setAttribute('color', new THREE.BufferAttribute(colourise(positions, geo, team), 3));
  skinGeometry(geo);
  geo.userData.bb = bb;
  return geo;
}

function colourise(pos, geo, team) {
  const n = pos.length / 3;
  const col = new Float32Array(n * 3);
  const bb = geo.boundingBox;
  const cy = (bb.min.y + bb.max.y) / 2;
  const c = new THREE.Color();
  const team_ = team === 'them' ? { plate: 0x8e2f24, plateDark: 0x4a140f, cloth: 0xbd9484, clothLight: 0xd9bcae, visor: 0xffd2a8 } : null;
  const plate = new THREE.Color(team_ ? team_.plate : PAL.plate);
  const plateDark = new THREE.Color(team_ ? team_.plateDark : PAL.plateDark);
  const cloth = new THREE.Color(team_ ? team_.cloth : PAL.cloth);
  const clothLight = new THREE.Color(team_ ? team_.clothLight : PAL.clothLight);
  const visor = new THREE.Color(team_ ? team_.visor : PAL.visor);
  const smooth = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const ax = Math.abs(x);
    const wing = smooth(ax, 0.38, 0.50);           // the membranes sweep wide on x
    const spar = wing * smooth(z, -0.34, -0.24);   // the leading edge of each wing
    const rifle = smooth(z, 0.19, 0.27) * smooth(y, 0.58, 0.68) * (1 - smooth(y, 1.34, 1.44)) * (1 - smooth(ax, 0.32, 0.42));
    const head = smooth(y, 1.55, 1.66);
    const visorBand = smooth(y, 1.58, 1.63) * (1 - smooth(y, 1.72, 1.77)) * smooth(z, 0.06, 0.14) * (1 - smooth(ax, 0.10, 0.16));
    const legs = 1 - smooth(y, 0.55, 0.95);        // shins and boots read as under-suit
    const core = (1 - smooth(ax, 0.10, 0.18)) * (1 - smooth(Math.abs(z + 0.05), 0.05, 0.22));

    c.copy(plate).lerp(plateDark, 0.35 * (1 - head) * (1 - wing));
    c.lerp(cloth, wing); c.lerp(clothLight, wing * 0.6 * (1 - spar));
    c.lerp(PAL.metal, Math.max(spar * 0.85, rifle));
    c.lerp(PAL.dark, Math.max(legs * 0.75, core * 0.8) * (1 - wing) * (1 - head));
    c.lerp(visor, visorBand);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  return col;
}

let GEOS = null;

// one geometry per team, shared by every player of that team
export function getBodyGeo(team) {
  return GEOS ? GEOS[team === 'them' ? 'them' : 'us'] : null;
}

export async function loadBody() {
  if (GEOS) return GEOS;
  const res = await fetch(BODY_URL);
  if (!res.ok) throw new Error('body fetch failed: ' + res.status);
  const glb = parseGLB(await res.arrayBuffer());
  GEOS = { us: buildBody(glb, 'us'), them: buildBody(glb, 'them') };
  GEOS.us.userData.shared = true;
  GEOS.them.userData.shared = true;
  return GEOS;
}
