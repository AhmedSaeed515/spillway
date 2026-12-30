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
  plate: new THREE.Color(0x1b8496),      // his player concept plate, both teams keep it
  plateDark: new THREE.Color(0x0a3f49),
  cloth: new THREE.Color(0x86a8ad),      // wing membrane, lighter than the plate
  clothLight: new THREE.Color(0xb6ccce),
  spar: new THREE.Color(0x2c363d),       // wing frame: leading edge and spars
  sparLight: new THREE.Color(0x55636c),
  metal: new THREE.Color(0x5f6b77),      // rifle: lifted a couple of values off the gloves
  metalSheen: new THREE.Color(0xa8b8c4),
  dark: new THREE.Color(0x0a1013),       // under-suit
  soft: new THREE.Color(0x162024),       // matte soft kit, a lift off the under-suit
  leather: new THREE.Color(0x2b2018),    // straps and buckles
  visor: new THREE.Color(0xd8fbff),
};
// team one is blue, team two is red: the armour plate carries the team hue,
// the metal, the under-suit and the wing frame stay neutral
const TEAM = {
  us: {
    plate: new THREE.Color(0x1b8496), plateDark: new THREE.Color(0x0a3f49),
    cloth: new THREE.Color(0x86a8ad), clothLight: new THREE.Color(0xb6ccce),
    accent: new THREE.Color(0x4fe8ff),
  },
  them: {
    plate: new THREE.Color(0x93291f), plateDark: new THREE.Color(0x3a0e0a),
    cloth: new THREE.Color(0x9a8884), clothLight: new THREE.Color(0xc4b3ac),
    accent: new THREE.Color(0xff3a2a),
  },
};

// boots at y=0, 1.8 m to the top of the head (wings go higher, that is fine)
export const BODY_SCALE = 0.994;

// the rifle is welded into the body shell. Cut it out: any triangle whose
// centroid sits inside the rifle box and away from the hands goes. The hands
// are kept by distance to the hand segments, because the fingers wrap the grip.
const RIFLE_BOX = { z: 0.20, y0: 0.20, y1: 1.46, ax: 0.44 };
const HAND_SEGS = [
  [[-0.21, 1.10, 0.26], [-0.19, 1.06, 0.36]],
  [[-0.26, 1.22, 0.10], [-0.21, 1.10, 0.26]],
  [[0.21, 1.10, 0.26], [0.19, 1.06, 0.36]],
  [[0.26, 1.22, 0.10], [0.21, 1.10, 0.26]],
];
function segDist3(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const apx = p[0] - a[0], apy = p[1] - a[1], apz = p[2] - a[2];
  const l2 = abx * abx + aby * aby + abz * abz || 1e-9;
  let t = (apx * abx + apy * aby + apz * abz) / l2;
  t = Math.max(0, Math.min(1, t));
  const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function cutRifle(positions, indices, keepRadius = 0.125) {
  const keep = [];
  let cut = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    const cx = (positions[a * 3] + positions[b * 3] + positions[c * 3]) / 3;
    const cy = (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1]) / 3;
    const cz = (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2]) / 3;
    let drop = false;
    // strap and stock leftovers that hang in front of the shins
    if (cz > 0.21 && cy < 0.98 && Math.abs(cx) > 0.08) drop = true;
    if (cz > RIFLE_BOX.z && cy > RIFLE_BOX.y0 && cy < RIFLE_BOX.y1 && Math.abs(cx) < RIFLE_BOX.ax) {
      let near = 1e9;
      for (const [p0, p1] of HAND_SEGS) near = Math.min(near, segDist3([cx, cy, cz], p0, p1));
      if (near > keepRadius) drop = true;
    }
    if (drop) cut++;
    else keep.push(a, b, c);
  }
  return { indices: dropSmallPieces(positions, new Uint32Array(keep), 400), cutTris: cut };
}

// after the cut, anything that is not part of the main shell is leftover gun
function dropSmallPieces(positions, indices, minTris) {
  const n = positions.length / 3;
  const par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let t = 0; t < indices.length; t += 3) {
    const a = find(indices[t]), b = find(indices[t + 1]), c = find(indices[t + 2]);
    par[a] = b; par[b] = c;
  }
  const tris = new Map();
  for (let t = 0; t < indices.length; t += 3) tris.set(find(indices[t]), (tris.get(find(indices[t])) || 0) + 1);
  const keep = new Uint32Array(indices.length);
  let w = 0;
  for (let t = 0; t < indices.length; t += 3) {
    if ((tris.get(find(indices[t])) || 0) >= minTris) { keep[w++] = indices[t]; keep[w++] = indices[t + 1]; keep[w++] = indices[t + 2]; }
  }
  return keep.subarray(0, w);
}

export function buildBody(glb, team) {
  let { positions, indices } = weld(glb.positions, glb.indices);
  ({ positions, indices } = dropSpecks(positions, indices));
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] *= BODY_SCALE;
    positions[i + 1] = (positions[i + 1] + 1.0) * BODY_SCALE;
    positions[i + 2] *= BODY_SCALE;
  }
  const cutRes = cutRifle(positions, indices);
  indices = cutRes.indices;
  const geo = new THREE.BufferGeometry();
  geo.userData.cutTris = cutRes.cutTris;
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  geo.setAttribute('color', new THREE.BufferAttribute(colourise(positions, geo.attributes.normal.array, team), 3));
  skinGeometry(geo);
  geo.userData.bb = bb;
  return geo;
}

const smooth = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const band = (v, centre, half) => 1 - smooth(Math.abs(v - centre), half * 0.55, half);
// cheap deterministic hash so membrane panels do not band on a smooth gradient
const hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

// wing geometry, measured off the mesh: span on |x| 0.45..0.94, chord on z -0.507..-0.185
const WING = { root: 0.45, tip: 0.94, lead: -0.507, trail: -0.185 };
const SPARS = [0.17, 0.39, 0.61, 0.83];   // fractions of span, running out from the root

function colourise(pos, nrm, team) {
  const n = pos.length / 3;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color();
  // spatial hash, used to tell the thin wire of the knee strap from the sheet of
  // cloth hanging beside it: a wire vertex has a handful of neighbours, a sheet
  // has dozens
  const CELL = 0.03, grid = new Map();
  for (let i = 0; i < n; i++) {
    const k = Math.floor(pos[i * 3] / CELL) + '|' + Math.floor(pos[i * 3 + 1] / CELL) + '|' + Math.floor(pos[i * 3 + 2] / CELL);
    let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i);
  }
  // a wire is a tube: within a couple of centimetres there is surface facing the
  // other way. A sheet or a plate never has that, only its own front side.
  const neighbourCount = (i) => {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const nx = nrm[i * 3], ny = nrm[i * 3 + 1], nz = nrm[i * 3 + 2];
    const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL), gz = Math.floor(z / CELL);
    let best = 1;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const a = grid.get((gx + dx) + '|' + (gy + dy) + '|' + (gz + dz));
      if (!a) continue;
      for (const j of a) {
        if (j === i) continue;
        const ddx = pos[j * 3] - x, ddy = pos[j * 3 + 1] - y, ddz = pos[j * 3 + 2] - z;
        if (ddx * ddx + ddy * ddy + ddz * ddz > 0.000625) continue;
        const d = nx * nrm[j * 3] + ny * nrm[j * 3 + 1] + nz * nrm[j * 3 + 2];
        if (d < best) best = d;
      }
    }
    return best < -0.4 ? 1 : 0;   // 1 = tube, 0 = sheet
  };
  const T = TEAM[team === 'them' ? 'them' : 'us'];
  const plate = T.plate, plateDark = T.plateDark, cloth = T.cloth, clothLight = T.clothLight, accent = T.accent;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const ax = Math.abs(x);
    const ny = nrm[i * 3 + 1];
    const wing = smooth(ax, 0.38, 0.50);
    // the rifle mask also caught the hands, which sat inside its box; the fist
    // has to take the arm's team colour, so the hand segments are exempt
    let nearHand = 1e9;
    for (const [p0, p1] of HAND_SEGS) nearHand = Math.min(nearHand, segDist3([x, y, z], p0, p1));
    const handK = 1 - smooth(nearHand, 0.10, 0.15);
    const rifle = smooth(z, 0.19, 0.27) * smooth(y, 0.58, 0.68) * (1 - smooth(y, 1.34, 1.44)) * (1 - smooth(ax, 0.32, 0.42)) * (1 - handK);
    const head = smooth(y, 1.55, 1.66);
    const visorBand = smooth(y, 1.58, 1.63) * (1 - smooth(y, 1.72, 1.77)) * smooth(z, 0.06, 0.14) * (1 - smooth(ax, 0.10, 0.16));
    const legs = 1 - smooth(y, 0.55, 0.95);
    const core = (1 - smooth(ax, 0.10, 0.18)) * (1 - smooth(Math.abs(z + 0.05), 0.05, 0.22));

    // --- wing: frame, spars, panelled membrane, rim
    const span = Math.min(1, Math.max(0, (ax - WING.root) / (WING.tip - WING.root)));
    const chord = Math.min(1, Math.max(0, (z - WING.lead) / (WING.trail - WING.lead)));
    let sparLine = 0;
    for (const s0 of SPARS) sparLine = Math.max(sparLine, band(span, s0, 0.045));
    const leadingEdge = 1 - smooth(chord, 0.02, 0.12);
    const frame = Math.max(leadingEdge, sparLine * 0.85, 1 - smooth(span, 0.0, 0.05));
    // membrane panels between the spars, each one a slightly different value
    let panel = 0; for (const s0 of SPARS) if (span > s0) panel++;
    const panelTone = (hash(panel, 3.1) - 0.5) * 0.16;
    const ripple = 0.05 * Math.sin(span * 21 + chord * 9) + 0.04 * (hash(Math.round(span * 40), Math.round(chord * 12)) - 0.5);
    const membrane = cloth.clone().lerp(clothLight, 0.45 * (1 - chord) + 0.2 * panelTone * 4 * 0.25);
    membrane.offsetHSL(0, 0, panelTone + ripple);
    // the rim: the outer edge of the wing and the trailing edge catch the light
    const rim = Math.max(1 - smooth(span, 0.90, 0.99), smooth(chord, 0.90, 0.99) * 0.6);

    c.copy(plate).lerp(plateDark, 0.35 * (1 - head) * (1 - wing));
    c.lerp(membrane, wing);
    c.lerp(PAL.sparLight, wing * frame * 0.35);
    c.lerp(PAL.spar, wing * frame * 0.85);
    c.lerp(clothLight, wing * rim * 0.55);

    // --- rifle: lifted value with a sheen along the top of the barrel
    c.lerp(PAL.metal, rifle);
    c.lerp(PAL.metalSheen, rifle * Math.max(0, ny) * 0.55);

    c.lerp(PAL.dark, Math.max(legs * 0.75, core * 0.8) * (1 - wing) * (1 - head) * (1 - rifle * 0.6));

    // kit on the right knee: the hanging tab reads as soft cloth, the loop around
    // it as a leather strap. Same geometry, only the material changes.
    const nearKnee = smooth(x, 0.00, 0.03) * smooth(y, 0.34, 0.40) * (1 - smooth(y, 0.99, 1.04)) * (1 - smooth(ax, 0.30, 0.36));
    if (nearKnee > 0.05) {
      const wire = neighbourCount(i) * nearKnee;
      const sheet = (1 - wire) * nearKnee * smooth(z, 0.09, 0.13);
      c.lerp(PAL.soft, sheet * 0.92);
      c.lerp(PAL.leather, wire * 0.92);
    }
    // the strap loop wraps behind the knee, where the sheet mask does not reach,
    // so catch it on its own: a wire has a handful of neighbours, nothing else
    // in that patch of leg does
    const loopZone = smooth(x, 0.00, 0.03) * smooth(y, 0.50, 0.56) * (1 - smooth(y, 0.92, 0.98)) * (1 - smooth(ax, 0.30, 0.36));
    if (loopZone > 0.05) {
      const wire2 = neighbourCount(i) * loopZone;
      c.lerp(PAL.leather, wire2 * 0.92);
    }

    // --- team colour on accents only: visor, shoulder caps, spine stripe
    const shoulder = smooth(ax, 0.20, 0.26) * (1 - smooth(ax, 0.34, 0.40)) * smooth(y, 1.28, 1.34) * (1 - smooth(y, 1.46, 1.52));
    const spine = (1 - smooth(ax, 0.07, 0.12)) * smooth(-z, 0.10, 0.16) * smooth(y, 0.85, 0.95) * (1 - smooth(y, 1.45, 1.52));
    const accentW = Math.max(visorBand, shoulder * 0.9, spine * 0.8);
    c.lerp(accent, accentW);
    c.lerp(PAL.visor, visorBand * 0.75);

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
