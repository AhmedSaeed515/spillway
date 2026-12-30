// Skeleton for the winged soldier. The mesh is a single welded shell in a fixed
// flying pose, so that pose is the bind pose and every clip is an offset from it.
// Joint positions are measured from the mesh: I sliced it along y and took the
// centroid of each limb's cross-section (see the numbers beside each joint).
import * as THREE from '../vendor/three.module.min.js';

// model space after bake: feet at y 0, head top 1.80, faces +z, rifle on +x
export const JOINTS = {
  root:      [0, 0.00, 0.00],
  hips:      [0, 0.95, -0.02],   // band y .9-1.0 centroid
  spine:     [0, 1.10, 0.00],    // band y 1.0-1.1
  chest:     [0, 1.32, -0.02],   // band y 1.3-1.4
  neck:      [0, 1.50, -0.04],   // band y 1.4-1.5
  head:      [0, 1.58, -0.04],   // band y 1.5-1.6
  headTop:   [0, 1.80, -0.05],
  // left is -x, right is +x; the rifle sits on +x at chest height
  clavL:     [-0.07, 1.44, -0.02],
  shoulderL: [-0.20, 1.42, 0.02], // widest torso point in y 1.4-1.5
  elbowL:    [-0.26, 1.22, 0.10], // arm centroid in y 1.15-1.25
  handL:     [-0.21, 1.10, 0.26],
  handTipL:  [-0.19, 1.06, 0.36],
  clavR:     [0.07, 1.44, -0.02],
  shoulderR: [0.20, 1.42, 0.02],
  elbowR:    [0.26, 1.22, 0.10],
  handR:     [0.21, 1.10, 0.26],
  handTipR:  [0.19, 1.06, 0.36],
  // the trailing leg: hip, knee low and back, foot down at -0.27
  hipL:      [-0.13, 0.95, -0.02],
  kneeL:     [-0.22, 0.45, -0.28],
  ankleL:    [-0.26, 0.10, -0.28],
  toeL:      [-0.27, 0.02, -0.40],
  // the tucked leg: knee up and forward, shin back down
  hipR:      [0.13, 0.95, -0.02],
  kneeR:     [0.13, 0.70, 0.20],
  ankleR:    [0.10, 0.40, -0.20],
  toeR:      [0.10, 0.32, -0.30],
  // wings: rooted at the shoulder blades, sweeping up and back to x .93
  wingRootL: [-0.20, 1.46, -0.24],
  wingMidL:  [-0.55, 1.66, -0.32],
  wingTipL:  [-0.90, 1.90, -0.47],
  wingRootR: [0.20, 1.46, -0.24],
  wingMidR:  [0.55, 1.66, -0.32],
  wingTipR:  [0.90, 1.90, -0.47],
};

// name -> [parent, position]
const TREE = [
  ['hips', 'root'], ['spine', 'hips'], ['chest', 'spine'], ['neck', 'chest'], ['head', 'neck'],
  ['clavL', 'chest'], ['shoulderL', 'clavL'], ['elbowL', 'shoulderL'], ['handL', 'elbowL'], ['handTipL', 'handL'],
  ['clavR', 'chest'], ['shoulderR', 'clavR'], ['elbowR', 'shoulderR'], ['handR', 'elbowR'], ['handTipR', 'handR'],
  ['hipL', 'hips'], ['kneeL', 'hipL'], ['ankleL', 'kneeL'], ['toeL', 'ankleL'],
  ['hipR', 'hips'], ['kneeR', 'hipR'], ['ankleR', 'kneeR'], ['toeR', 'ankleR'],
  ['wingRootL', 'chest'], ['wingMidL', 'wingRootL'], ['wingTipL', 'wingMidL'],
  ['wingRootR', 'chest'], ['wingMidR', 'wingRootR'], ['wingTipR', 'wingMidR'],
];

export function buildSkeleton() {
  const bones = {};
  for (const name of Object.keys(JOINTS)) {
    const b = new THREE.Bone();
    b.name = name;
    bones[name] = b;
  }
  for (const [name, parent] of TREE) {
    const p = JOINTS[parent], c = JOINTS[name];
    bones[name].position.set(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
    bones[parent].add(bones[name]);
  }
  bones.root.position.set(JOINTS.root[0], JOINTS.root[1], JOINTS.root[2]);
  return bones;
}

// bones that may influence a vertex, by region; the rifle and the wings are
// welded to the body so they are selected by position, not by shell
const BODY_BONES = ['hips', 'spine', 'chest', 'neck', 'head',
  'clavL', 'shoulderL', 'elbowL', 'handL', 'clavR', 'shoulderR', 'elbowR', 'handR',
  'hipL', 'kneeL', 'ankleL', 'toeL', 'hipR', 'kneeR', 'ankleR', 'toeR'];

function segDist(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const apx = p[0] - a[0], apy = p[1] - a[1], apz = p[2] - a[2];
  const len2 = abx * abx + aby * aby + abz * abz || 1e-9;
  let t = (apx * abx + apy * aby + apz * abz) / len2;
  t = Math.max(0, Math.min(1, t));
  const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// parent of each bone, so a bone's segment runs from its parent joint to itself
const SEG_PARENT = {};
for (const [name, parent] of TREE) SEG_PARENT[name] = parent;

export function skinGeometry(geo) {
  const pos = geo.attributes.position.array;
  const n = pos.length / 3;
  const names = Object.keys(JOINTS);
  const idx = {};
  names.forEach((nm, i) => { idx[nm] = i; });

  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  const rigid = new Uint8Array(n);
  const smooth = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));

  const bodyWeights = (p) => {
    const best = [];
    for (const nm of BODY_BONES) {
      const a = JOINTS[SEG_PARENT[nm]] || JOINTS[nm];
      const d = segDist(p, a, JOINTS[nm]);
      best.push([idx[nm], 1 / Math.pow(d + 0.035, 3.2)]);
    }
    best.sort((x, y) => y[1] - x[1]);
    const top = best.slice(0, 4);
    const sum = top.reduce((s, e) => s + e[1], 0) || 1;
    return top.map(e => [e[0], e[1] / sum]);
  };

  const wingWeights = (p) => {
    const side = p[0] < 0 ? 'L' : 'R';
    const chain = ['wingRoot' + side, 'wingMid' + side, 'wingTip' + side];
    const raw = chain.map(nm => 1 / Math.pow(segDist(p, JOINTS[SEG_PARENT[nm]] || JOINTS[nm], JOINTS[nm]) + 0.02, 3));
    const sum = raw.reduce((s, v) => s + v, 0) || 1;
    return chain.map((nm, k) => [idx[nm], raw[k] / sum]);
  };

  // mix two weight lists by k
  const mix = (a, b, k) => {
    const m = new Map();
    for (const [bi, w] of a) m.set(bi, (m.get(bi) || 0) + w * (1 - k));
    for (const [bi, w] of b) m.set(bi, (m.get(bi) || 0) + w * k);
    return [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
  };

  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const ax = Math.abs(p[0]);
    let w = bodyWeights(p);

    // rifle: rigid to the right hand, feathered over a 3 cm band at its edge
    const rifleK = smooth(p[2], 0.23, 0.29) * smooth(p[1], 0.86, 0.92) * (1 - smooth(p[0], -0.12, -0.05));
    if (rifleK > 0) w = mix(w, [[idx.handR, 1]], rifleK);
    if (rifleK > 0.995) rigid[i] = 1;

    // wings: the wing chain only, feathered where the membrane meets the back
    const wingK = smooth(ax, 0.41, 0.47);
    if (wingK > 0) w = mix(w, wingWeights(p), wingK);

    const sum = w.reduce((s, e) => s + e[1], 0) || 1;
    for (let k = 0; k < 4; k++) {
      skinIndex[i * 4 + k] = w[k] ? w[k][0] : 0;
      skinWeight[i * 4 + k] = w[k] ? w[k][1] / sum : 0;
    }
  }

  // smooth the weights over the mesh so the deformation does not crease
  const adj = adjacency(geo, n);
  for (let pass = 0; pass < 3; pass++) {
    const outI = new Uint16Array(skinIndex);
    const outW = new Float32Array(skinWeight);
    for (let i = 0; i < n; i++) {
      if (rigid[i]) continue;
      const nb = adj[i];
      if (!nb || !nb.length) continue;
      const acc = new Map();
      for (let k = 0; k < 4; k++) {
        if (skinWeight[i * 4 + k] > 0) acc.set(skinIndex[i * 4 + k], skinWeight[i * 4 + k] * 2.2);
      }
      for (const j of nb) {
        for (let k = 0; k < 4; k++) {
          const bi = skinIndex[j * 4 + k], bw = skinWeight[j * 4 + k];
          if (bw > 0) acc.set(bi, (acc.get(bi) || 0) + bw);
        }
      }
      const list = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = list.reduce((s, e) => s + e[1], 0) || 1;
      for (let k = 0; k < 4; k++) {
        outI[i * 4 + k] = list[k] ? list[k][0] : 0;
        outW[i * 4 + k] = list[k] ? list[k][1] / sum : 0;
      }
    }
    skinIndex.set(outI); skinWeight.set(outW);
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  return geo;
}

function adjacency(geo, n) {
  const index = geo.index.array;
  const adj = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    adj[a].add(b); adj[a].add(c);
    adj[b].add(a); adj[b].add(c);
    adj[c].add(a); adj[c].add(b);
  }
  return adj.map(s => [...s]);
}

// ---- clips. Every value is an offset in radians from the flying bind pose, and
// because the bind pose is asymmetric, the ground clips have to undo it first.
const ZERO = [0, 0, 0];
const clip = (o) => o || ZERO;

// legs under the body for anything that is not flying: undo the trailing knee and
// the tucked knee, then swing
const STANCE = {
  hipL: [0.48, 0, 0], kneeL: [-0.10, 0, 0],
  hipR: [-0.72, 0, 0], kneeR: [0.90, 0, 0],
};

export const CLIPS = {
  // low hover-glide: the locomotion this design actually wants. Legs trail,
  // wings wide, no planted feet, so nothing has to fight the bind pose
  glide: {
    hips: [0.10, 0, 0], chest: [0.12, 0, 0], head: [-0.18, 0, 0],
    hipL: [0.10, 0, 0.06], kneeL: [0.38, 0, 0], ankleL: [0.12, 0, 0],
    hipR: [-0.20, 0, -0.06], kneeR: [0.58, 0, 0], ankleR: [0.10, 0, 0],
    shoulderL: [0.34, 0, -0.44], elbowL: [0.32, 0, 0],
    shoulderR: [0.26, 0, 0.40], elbowR: [0.26, 0, 0],
    wingRootL: [0, 0, 0.34], wingMidL: [0, 0, 0.24],
    wingRootR: [0, 0, -0.34], wingMidR: [0, 0, -0.24],
  },
  idle: {
    hips: [0.02, 0, 0], chest: [-0.04, 0, 0], head: [0.06, 0, 0],
    hipL: [0.22, 0, 0.05], kneeL: [0.18, 0, 0],
    hipR: [-0.30, 0, -0.05], kneeR: [0.45, 0, 0],
    shoulderL: [-0.10, 0, -0.16], elbowL: [0.10, 0, 0],
    shoulderR: [-0.06, 0, 0.10], elbowR: [0.06, 0, 0],
    wingRootL: [0, 0, 0.10], wingMidL: [0, 0, 0.08], wingRootR: [0, 0, -0.10], wingMidR: [0, 0, -0.08],
  },
  run: {
    ...STANCE,
    hips: [0.06, 0, 0], chest: [0.04, 0, 0], head: [-0.10, 0, 0],
    shoulderL: [0.20, 0, -0.12], elbowL: [0.30, 0, 0],
    shoulderR: [0.10, 0, 0.12], elbowR: [0.20, 0, 0],
    wingRootL: [0, 0, 0.24], wingMidL: [0, 0, 0.18], wingRootR: [0, 0, -0.24], wingMidR: [0, 0, -0.18],
  },
  jet: {
    hips: [-0.10, 0, 0], chest: [0.10, 0, 0], head: [-0.16, 0, 0],
    hipL: [0.30, 0, 0.08], kneeL: [0.55, 0, 0], ankleL: [0.20, 0, 0],
    hipR: [-0.55, 0, -0.08], kneeR: [0.70, 0, 0], ankleR: [0.15, 0, 0],
    shoulderL: [0.30, 0, -0.34], elbowL: [0.45, 0, 0],
    shoulderR: [0.22, 0, 0.30], elbowR: [0.30, 0, 0],
    wingRootL: [0, 0, -0.30], wingMidL: [0, 0, -0.22], wingRootR: [0, 0, 0.30], wingMidR: [0, 0, 0.22],
  },
  aim: {
    hips: [0.04, 0, 0], chest: [-0.06, 0, 0], head: [0.10, 0, 0],
    shoulderL: [-0.26, 0, -0.10], elbowL: [-0.20, 0, 0],
    shoulderR: [-0.30, 0, 0.06], elbowR: [-0.16, 0, 0],
    wingRootL: [0, 0, 0.16], wingRootR: [0, 0, -0.16],
  },
  hit: {
    hips: [-0.16, 0, 0.06], chest: [-0.22, 0.10, 0], head: [0.26, -0.12, 0],
    shoulderL: [0.20, 0, -0.40], elbowL: [0.30, 0, 0],
    shoulderR: [0.10, 0, 0.36], elbowR: [0.20, 0, 0],
    wingRootL: [0, 0, -0.22], wingRootR: [0, 0, 0.22],
  },
};

const ALL_BONES = Object.keys(JOINTS).filter(n => n !== 'root');

// blends the clips and eases every bone toward the result
export class Poser {
  constructor(bones) {
    this.bones = bones;
    this.cur = {};
    for (const n of ALL_BONES) this.cur[n] = [0, 0, 0];
  }

  update(dt, st) {
    const speed = Math.min(1, (st.speed || 0) / 7);
    const air = st.onGround ? 0 : 1;
    const jet = st.jetting ? 1 : 0;
    const aim = st.aim || 0;
    const hit = st.hit || 0;
    const idle = Math.max(0, 1 - speed - jet - aim - hit);
    const ground = speed * (1 - jet) * (1 - air * 0.85);
    const run = st.forceRun ? ground : 0;
    const glide = st.forceRun ? 0 : ground;
    const weights = { idle, run, glide, jet: jet * (0.35 + air * 0.65), aim: aim * 0.9, hit };
    const total = Object.values(weights).reduce((a, b) => a + b, 0) || 1;

    const phase = st.phase || 0;
    const swing = Math.sin(phase), swing2 = Math.sin(phase + Math.PI);
    const rate = Math.min(1, dt * 12);

    for (const n of ALL_BONES) {
      const acc = [0, 0, 0];
      for (const [name, w] of Object.entries(weights)) {
        if (w <= 0.001) continue;
        const c = clip(CLIPS[name][n]);
        acc[0] += c[0] * w; acc[1] += c[1] * w; acc[2] += c[2] * w;
      }
      acc[0] /= total; acc[1] /= total; acc[2] /= total;

      // the run cycle's own swing, on top of the stance correction
      const runW = weights.run / total;
      if (runW > 0.001) {
        if (n === 'hipL') acc[0] += swing * 0.62 * runW;
        if (n === 'hipR') acc[0] += swing2 * 0.62 * runW;
        if (n === 'kneeL') acc[0] += Math.max(0, -swing) * 0.85 * runW;
        if (n === 'kneeR') acc[0] += Math.max(0, -swing2) * 0.85 * runW;
        if (n === 'shoulderL') acc[0] += swing2 * 0.40 * runW;
        if (n === 'shoulderR') acc[0] += swing * 0.20 * runW;
      }
      // a slow hover breath and a fast wing flutter while the jets burn
      const glideW = weights.glide / total;
      if (glideW > 0.001) {
        const s1 = Math.sin((st.t || 0) * 2.1), s2 = Math.sin((st.t || 0) * 2.1 + 1.6);
        if (n === 'hipL') acc[0] += s1 * 0.10 * glideW;
        if (n === 'hipR') acc[0] += s2 * 0.10 * glideW;
        if (n === 'kneeL') acc[0] += Math.max(0, -s1) * 0.18 * glideW;
        if (n === 'kneeR') acc[0] += Math.max(0, -s2) * 0.18 * glideW;
        if (n === 'wingMidL') acc[2] += Math.sin((st.t || 0) * 1.4) * 0.07 * glideW;
        if (n === 'wingMidR') acc[2] -= Math.sin((st.t || 0) * 1.4) * 0.07 * glideW;
      }
      const bob = Math.sin((st.t || 0) * 1.7);
      if (n === 'wingMidL') acc[2] += bob * 0.06 + Math.sin((st.t || 0) * 9) * 0.05 * jet;
      if (n === 'wingMidR') acc[2] -= bob * 0.06 + Math.sin((st.t || 0) * 9) * 0.05 * jet;

      const cur = this.cur[n];
      cur[0] += (acc[0] - cur[0]) * rate;
      cur[1] += (acc[1] - cur[1]) * rate;
      cur[2] += (acc[2] - cur[2]) * rate;
      this.bones[n].rotation.set(cur[0], cur[1], cur[2]);
    }
  }
}
