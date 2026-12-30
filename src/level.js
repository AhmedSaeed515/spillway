// The town behind the dam: built from code, merged into a handful of draw calls.
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG, PALETTE } from './config.js';

// ---------- geometry merging ----------
class Builder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; }
  add(geo, matrix, color, uvScale = 0.28) {
    const src = geo.index ? geo.toNonIndexed() : geo.clone();
    const g = src.applyMatrix4(matrix);
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    const c = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.uv.push(u.getX(i) * uvScale * 4, u.getY(i) * uvScale * 4);
      this.col.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  addBox(w, h, d, x, y, z, color, rotY = 0, uvScale = 0.28) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(1, 1, 1));
    const g = new THREE.BoxGeometry(w, h, d);
    // stretch uv by face size so textures keep scale
    const uv = g.attributes.uv;
    const pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const ax = Math.abs(px) / (w / 2), ay = Math.abs(py) / (h / 2), az = Math.abs(pz) / (d / 2);
      const su = (ax > 0.99 && az > 0.99) ? w : (az > 0.99 ? w : d);
      const sv = (ay > 0.99 && az > 0.99) ? h : (ay > 0.99 ? h : Math.max(w, d));
      uv.setXY(i, uv.getX(i) * su * uvScale, uv.getY(i) * sv * uvScale);
    }
    this.add(g, m, color, 1);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
  get empty() { return this.pos.length === 0; }
}

function pick(arr, r) { return arr[Math.floor(r() * arr.length) % arr.length]; }

// a window with a round head, bottom edge at y=0, centred on x=0 (sheet 04)
function archGeo(w, h, seg = 10) {
  const rad = w / 2;
  const sh = new THREE.Shape();
  sh.moveTo(-rad, 0);
  sh.lineTo(-rad, h - rad);
  sh.absarc(0, h - rad, rad, Math.PI, 0, true);
  sh.lineTo(rad, 0);
  sh.closePath();
  return new THREE.ShapeGeometry(sh, seg);
}

// ---------- world ----------
export class Level {
  constructor(scene, textures) {
    this.scene = scene;
    this.tex = textures;
    this.colliders = [];   // {min:Vector3,max:Vector3}
    this.roofSpots = [];   // hookable anchors on rooftops
    this.windows = [];
    this.animated = [];
    this.rnd = (() => { let s = 20261230; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
    this.build();
  }

  addCollider(w, h, d, x, y, z) {
    this.colliders.push({
      min: new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2),
      max: new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2),
    });
  }

  build() {
    const r = this.rnd;
    const plaster = new Builder(), roof = new Builder(), stone = new Builder(), glass = new Builder();
    const timber = new Builder();
    const awnA = new Builder(), awnB = new Builder();
    const W = CONFIG.worldSize;

    // ---- ground
    const gTex = this.tex.ground.clone();
    gTex.repeat.set(260, 260);
    gTex.needsUpdate = true;
    const gBump = this.tex.bump.ground.clone();
    gBump.repeat.set(260, 260);
    gBump.needsUpdate = true;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400, 1, 1),
      new THREE.MeshStandardMaterial({ map: gTex, bumpMap: gBump, bumpScale: 0.22, color: 0xffffff, roughness: 0.98, metalness: 0 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // plaza under the node
    const plazaTex = this.tex.stone.clone();
    plazaTex.repeat.set(6, 6);
    plazaTex.needsUpdate = true;
    const plazaBump = this.tex.bump.stone.clone();
    plazaBump.repeat.set(6, 6);
    plazaBump.needsUpdate = true;
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(16, 40),
      new THREE.MeshStandardMaterial({ map: plazaTex, bumpMap: plazaBump, bumpScale: 0.2, color: 0xcbb89f, roughness: 0.9 }));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // ---- moat ring, spillway channel, bridges (sheet 05)
    const wTex2 = this.tex.water.clone(); wTex2.repeat.set(9, 9); wTex2.needsUpdate = true;
    const wBump2 = this.tex.waterBump.clone(); wBump2.repeat.set(9, 9); wBump2.needsUpdate = true;
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x9fd8dd, map: wTex2, roughness: 0.12, metalness: 0.42,
      bumpMap: wBump2, bumpScale: 0.5, transparent: true, opacity: 0.92 });
    const moat = new THREE.Mesh(new THREE.RingGeometry(21, 26.5, 64, 1), waterMat);
    moat.rotation.x = -Math.PI / 2; moat.position.y = 0.06;
    this.scene.add(moat);
    this.animated.push((t) => { wTex2.offset.set(t * 0.008, t * 0.005); wBump2.offset.set(-t * 0.011, t * 0.007); });

    // curbs: two continuous stone lips around the moat
    const curbMat = new THREE.MeshStandardMaterial({ map: this.tex.stone, bumpMap: this.tex.bump.stone, bumpScale: 0.12, color: 0xb5a68c, roughness: 0.9, side: THREE.DoubleSide });
    const curbMat2 = new THREE.MeshStandardMaterial({ map: this.tex.stone, bumpMap: this.tex.bump.stone, bumpScale: 0.12, color: 0xb5a68c, roughness: 0.9, side: THREE.DoubleSide });
    for (const rad of [21, 26.5]) {
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad + 0.12, 0.26, 64, 1, true), curbMat2);
      lip.position.y = 0.13; lip.receiveShadow = true;
      this.scene.add(lip);
      const cap = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.16, 5, 64), curbMat2);
      cap.rotation.x = -Math.PI / 2; cap.position.y = 0.26;
      this.scene.add(cap);
    }

    const curb = new Builder();

    // spillway channel from the dam into the moat
    const chTex2 = this.tex.stone.clone(); chTex2.repeat.set(2, 10); chTex2.needsUpdate = true;
    const chBump = this.tex.bump.stone.clone(); chBump.repeat.set(2, 10); chBump.needsUpdate = true;
    const chanW = 16, chanZ0 = -62, chanZ1 = -20;
    const channel = new THREE.Mesh(new THREE.PlaneGeometry(chanW, chanZ1 - chanZ0),
      new THREE.MeshStandardMaterial({ map: chTex2, bumpMap: chBump, bumpScale: 0.14, color: 0x6e685e, roughness: 0.9 }));
    channel.rotation.x = -Math.PI / 2;
    channel.position.set(0, 0.03, (chanZ0 + chanZ1) / 2);
    this.scene.add(channel);
    const chanWater = new THREE.Mesh(new THREE.PlaneGeometry(chanW - 3, chanZ1 - chanZ0 - 2), waterMat);
    chanWater.rotation.x = -Math.PI / 2;
    chanWater.position.set(0, 0.07, (chanZ0 + chanZ1) / 2);
    this.scene.add(chanWater);
    for (const sx of [-1, 1]) {
      curb.addBox(0.55, 0.26, chanZ1 - chanZ0 - 2, sx * (chanW / 2), 0.13, (chanZ0 + chanZ1) / 2, 0xa1907a, 0, 0.6);
    }

    // bridges over the moat at the four cardinal points
    const bridgeAt = (x, z, rot, len = 9) => {
      // deck
      stone.addBox(len, 0.34, 5.2, x, 0.17, z, 0x9d8b74, rot, 0.45);
      // side parapets
      for (const side of [-1, 1]) {
        const ox = Math.sin(rot) * side * 2.35;
        const oz = Math.cos(rot) * side * 2.35;
        stone.addBox(len, 0.62, 0.3, x + ox, 0.31, z + oz, 0x8d7d67, rot, 0.6);
        stone.addBox(len, 0.14, 0.44, x + ox, 0.69, z + oz, 0xa5947c, rot, 0.6);
      }
      // arch shadow underneath
      roof.addBox(len * 0.92, 0.5, 4.4, x, -0.2, z, 0x5f5245, rot, 0.5);
      this.addCollider(len, 0.34, 5.2, x, 0.17, z);
    };
    bridgeAt(0, 23.8, 0, 9);
    bridgeAt(0, -23.8, 0, 9);
    bridgeAt(23.8, 0, Math.PI / 2, 9);
    bridgeAt(-23.8, 0, Math.PI / 2, 9);

    // ---- gold loading cranes by the dam (sheet 04)
    for (const cx of [-30, 30]) {
      const cz2 = -46;
      stone.addBox(3.2, 0.6, 3.2, cx, 0.3, cz2, 0x8d7d67, 0, 0.5);
      this.addCollider(3.2, 0.6, 3.2, cx, 0.3, cz2);
      stone.addBox(3.4, 0.22, 3.4, cx, 0.72, cz2, 0xc9a24a, 0, 0.6);
      roof.addBox(0.55, 13, 0.55, cx, 7.1, cz2, 0xc9a24a, 0, 0.9);       // mast
      roof.addBox(9, 0.42, 0.42, cx + 3.4, 13.2, cz2, 0xc9a24a, 0, 0.9);  // jib
      roof.addBox(2.6, 0.34, 0.34, cx - 1.2, 13.2, cz2, 0xb08d3e, 0, 0.9); // counter jib
      roof.addBox(0.16, 4.4, 0.16, cx + 7.6, 10.9, cz2, 0x4a423a, 0, 0.9); // cable
      stone.addBox(0.7, 0.5, 0.7, cx + 7.6, 8.5, cz2, 0x8d7d67, 0, 0.9);  // hook block
      // guy wires
      for (const side of [-1, 1]) {
        roof.addBox(0.12, 5.2, 0.12, cx + side * 2.2, 11.0, cz2, 0x4a423a, 0, 0.9);
      }
      this.roofSpots.push(new THREE.Vector3(cx, 13.6, cz2));
    }

    // ---- perimeter cliffs (bound the arena)
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const rad = 68 + r() * 6;
      const h = 9 + r() * 16;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      stone.addBox(11 + r() * 8, h, 11 + r() * 8, x, h / 2 - 1, z, 0x6f5f4c, a + r(), 0.12);
      this.addCollider(14, h + 6, 14, x, h / 2 - 1, z);
    }

    // ---- the dam wall at -Z, with spillway gates and towers
    const damZ = -62;
    stone.addBox(150, 26, 12, 0, 12, damZ, 0x8b7f6c, 0, 0.1);
    this.addCollider(150, 26, 12, 0, 12, damZ);
    // buttresses
    for (let i = -3; i <= 3; i++) {
      stone.addBox(7, 22, 6, i * 21, 10, damZ + 7.5, 0x7d7263, 0, 0.1);
      this.addCollider(7, 22, 6, i * 21, 10, damZ + 7.5);
    }
    // gate towers
    for (const tx of [-26, 0, 26]) {
      stone.addBox(10, 34, 10, tx, 17, damZ + 2, 0x9a8d79, 0, 0.1);
      this.addCollider(10, 34, 10, tx, 17, damZ + 2);
      stone.addBox(12, 2, 12, tx, 34.5, damZ + 2, 0x6a6053, 0, 0.1);
    }
    // (the spillway channel is built with the moat below)

    // ---- water behind the dam
    const wTex = this.tex.water.clone(); wTex.repeat.set(6, 6); wTex.needsUpdate = true;
    const wBump = this.tex.waterBump.clone(); wBump.repeat.set(6, 6); wBump.needsUpdate = true;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(300, 120, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x9fd8dd, map: wTex, roughness: 0.16, metalness: 0.42,
        bumpMap: wBump, bumpScale: 0.6, transparent: true, opacity: 0.94 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 14.5, damZ - 62);
    this.scene.add(water);
    this.animated.push((t) => { wTex.offset.set(t * 0.006, t * 0.004); wBump.offset.set(-t * 0.009, t * 0.006); });

    // ---- town blocks: keep the middle plaza clear
    const blocks = [];
    const clearZones = [
      { x: 0, z: 0, r: 17 },        // node plaza
      { x: 0, z: 30, r: 13 },       // blue spawn
      { x: 0, z: -32, r: 13 },      // red spawn
      { x: 0, z: 20, r: 9 },        // spawn corridor
      { x: 0, z: 10, r: 9 },
      { x: 0, z: -20, r: 9 },
      { x: 0, z: -10, r: 9 },
    ];
    const clearOf = (x, z, pad) => {
      if (clearZones.some(c => Math.hypot(x - c.x, z - c.z) < c.r + pad)) return true;
      const r = Math.hypot(x, z);
      if (r > 18.5 - pad && r < 29 + pad) return true;          // moat ring
      if (Math.abs(x) < 11 + pad && z < -16) return true;        // spillway channel
      return false;
    };
    const rings = [
      { rad: 24, count: 10, w: [7, 11], h: [6, 15] },
      { rad: 38, count: 13, w: [8, 13], h: [7, 19] },
      { rad: 52, count: 14, w: [9, 14], h: [8, 22] },
    ];
    for (const ring of rings) {
      for (let i = 0; i < ring.count; i++) {
        const a = (i / ring.count) * Math.PI * 2 + (ring.rad === 38 ? 0.22 : 0) + (ring.rad === 52 ? 0.1 : 0);
        const rad = ring.rad + (r() - 0.5) * 6;
        const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
        if (z < -46) continue;                      // leave the dam approach open
        const w = ring.w[0] + r() * (ring.w[1] - ring.w[0]);
        const d = ring.w[0] + r() * (ring.w[1] - ring.w[0]);
        const h = ring.h[0] + r() * (ring.h[1] - ring.h[0]);
        if (clearOf(x, z, Math.max(w, d) * 0.5)) continue;
        const clash = blocks.some(b => Math.hypot(b.x - x, b.z - z) < (Math.max(b.w, b.d) + Math.max(w, d)) * 0.55);
        if (clash) continue;
        blocks.push({ x, z, w, d, h, rot: Math.atan2(-x, -z) + (r() - 0.5) * 0.4 });
      }
    }
    // a few hand-placed hero buildings framing the node sightlines
    for (const b of [
      { x: -20, z: 16, w: 10, d: 9, h: 13, rot: 0.12 },
      { x: 21, z: 15, w: 9, d: 10, h: 16, rot: -0.16 },
      { x: -19, z: -18, w: 11, d: 9, h: 11, rot: 0.3 },
      { x: 20, z: -19, w: 10, d: 10, h: 14, rot: -0.24 },
    ]) {
      if (clearOf(b.x, b.z, Math.max(b.w, b.d) * 0.5)) continue;
      if (blocks.some(o => Math.hypot(o.x - b.x, o.z - b.z) < (Math.max(o.w, o.d) + Math.max(b.w, b.d)) * 0.55)) continue;
      blocks.push(b);
    }

    for (const b of blocks) {
      const col = pick(PALETTE.plaster, r);
      plaster.addBox(b.w, b.h, b.d, b.x, b.h / 2, b.z, col, b.rot, 0.16);
      this.addCollider(b.w, b.h, b.d, b.x, b.h / 2, b.z);
      // plinth
      stone.addBox(b.w + 0.5, 0.8, b.d + 0.5, b.x, 0.4, b.z, 0x8a7861, b.rot, 0.2);
      // roof: flat slab + pitched cap
      const rc = pick(PALETTE.roof, r);
      roof.addBox(b.w + 1.2, 0.5, b.d + 1.2, b.x, b.h + 0.25, b.z, rc, b.rot, 0.5);
      const ridgeH = 1.1 + r() * 1.0;
      const roofM = new THREE.Matrix4().compose(
        new THREE.Vector3(b.x, b.h + 0.5 + ridgeH / 2, b.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, b.rot, 0)),
        new THREE.Vector3(1, 1, 1));
      const prism = new THREE.CylinderGeometry(0.0001, 1, 1, 4, 1);
      // pitched roof as a scaled 4-sided pyramid-ish wedge: use a cone with 4 segments rotated 45°
      const cone = new THREE.ConeGeometry(1, 1, 4);
      const cg = cone.clone();
      cg.scale(b.w * 0.78, ridgeH, b.d * 0.78);
      cg.rotateY(Math.PI / 4);
      const m2 = roofM.clone().multiply(new THREE.Matrix4().makeRotationY(b.rot));
      roof.add(cg, m2, rc, 0.6);
      // floor band
      for (let fl = 1; fl < Math.floor(b.h / 3.4); fl++) {
        plaster.addBox(b.w + 0.22, 0.22, b.d + 0.22, b.x, fl * 3.4 + 1.2, b.z, 0xb59a76, b.rot, 1);
      }
      // parapet cap
      plaster.addBox(b.w + 0.5, 0.35, b.d + 0.5, b.x, b.h - 0.15, b.z, 0xa88f6e, b.rot, 1);

      // windows on all four faces, framed
      const ca = Math.cos(b.rot), sa = Math.sin(b.rot);
      const faces = [
        { n: new THREE.Vector3(ca, 0, -sa), t: new THREE.Vector3(sa, 0, ca), w: b.d, off: b.w / 2 },
        { n: new THREE.Vector3(-ca, 0, sa), t: new THREE.Vector3(-sa, 0, -ca), w: b.d, off: b.w / 2 },
        { n: new THREE.Vector3(sa, 0, ca), t: new THREE.Vector3(ca, 0, -sa), w: b.w, off: b.d / 2 },
        { n: new THREE.Vector3(-sa, 0, -ca), t: new THREE.Vector3(-ca, 0, sa), w: b.w, off: b.d / 2 },
      ];
      for (const f of faces) {
        const cols = Math.max(1, Math.round(f.w / 4.2));
        const rows = Math.max(1, Math.floor((b.h - 2.4) / 3.3));
        const rotY = Math.atan2(f.n.x, f.n.z);
        for (let cx = 0; cx < cols; cx++) {
          for (let ry = 0; ry < rows; ry++) {
            if (r() > 0.72) continue;
            const off = (cx - (cols - 1) / 2) * (f.w / cols);
            const ly = 2.6 + ry * 3.2;
            const px = b.x + f.n.x * (f.off + 0.05) + f.t.x * off;
            const pz = b.z + f.n.z * (f.off + 0.05) + f.t.z * off;
            const lit = r() > 0.62;
            const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0));
            const at = (dx, dy, dz) => new THREE.Matrix4().compose(
              new THREE.Vector3(px + f.n.x * dx, ly + dy, pz + f.n.z * dx), q, new THREE.Vector3(1, 1, 1));
            // proud stone frame around an arched opening
            plaster.add(archGeo(1.76, 2.42), at(0.03, -1.15, 0), 0xbda684, 1);
            // the opening itself: lit or dark, unlit so it reads at any time of day
            glass.add(archGeo(1.36, 2.02), at(0.075, -1.01, 0), lit ? 0xffd9a0 : 0x2b2018, 1);
            // keystone and sill
            plaster.addBox(0.24, 0.3, 0.12, px + f.n.x * 0.12, ly + 1.19, pz + f.n.z * 0.12, 0xd2bb96, rotY, 1);
            plaster.addBox(1.94, 0.16, 0.26, px + f.n.x * 0.1, ly - 1.2, pz + f.n.z * 0.1, 0xc0a883, rotY, 1);
          }
        }
      }
      // ---- doorway with steps and a timber surround (sheet 04 building bases)
      const df = faces[Math.floor(r() * 4)];
      const drotY = Math.atan2(df.n.x, df.n.z);
      const dx3 = b.x + df.n.x * (df.off + 0.06), dz3 = b.z + df.n.z * (df.off + 0.06);
      glass.add(new THREE.PlaneGeometry(1.35, 2.5), new THREE.Matrix4().compose(
        new THREE.Vector3(dx3, 1.25, dz3),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, drotY, 0)), new THREE.Vector3(1, 1, 1)), 0x14100d, 1);
      timber.addBox(1.75, 0.22, 0.22, dx3 + df.n.x * 0.06, 2.62, dz3 + df.n.z * 0.06, 0x7a5535, drotY, 1);
      for (const side of [-1, 1]) {
        timber.addBox(0.2, 2.6, 0.2, dx3 + df.t.x * side * 0.78 + df.n.x * 0.05, 1.3, dz3 + df.t.z * side * 0.78 + df.n.z * 0.05, 0x7a5535, drotY, 1);
      }
      // two stone steps down to the street
      for (let st = 0; st < 2; st++) {
        const out = 0.42 + st * 0.36;
        const hh = 0.36 - st * 0.18;
        stone.addBox(1.9, hh, 0.42, dx3 + df.n.x * out, hh / 2, dz3 + df.n.z * out, 0x9d8b74, drotY, 0.5);
      }

      // ---- drainpipe on a corner
      if (b.h > 9) {
        const px3 = b.x + (ca * b.w / 2 + sa * b.d / 2) * 0.94;
        const pz3 = b.z + (-sa * b.w / 2 + ca * b.d / 2) * 0.94;
        roof.add(new THREE.CylinderGeometry(0.11, 0.11, b.h, 6),
          new THREE.Matrix4().makeTranslation(px3, b.h / 2, pz3), 0x6b5a44, 0.9);
        roof.addBox(0.3, 0.22, 0.3, px3, 0.12, pz3, 0x7d6a50, 0, 0.9);
      }

      // ---- shopfront awning on a street face
      const af = faces[Math.floor(r() * 4)];
      const arotY = Math.atan2(af.n.x, af.n.z);
      const ax = b.x + af.n.x * (af.off + 0.55), az = b.z + af.n.z * (af.off + 0.55);
      if (r() > 0.35) {
        const stripes = 6, sw = 3.4 / stripes;
        for (let i = 0; i < stripes; i++) {
          const off = (i - (stripes - 1) / 2) * sw;
          const col = i % 2 ? 0xe6dcc2 : (r() > 0.5 ? 0x2f7f86 : 0xa8433a);
          const cx2 = ax + af.t.x * off, cz2 = az + af.t.z * off;
          const m = new THREE.Matrix4().compose(
            new THREE.Vector3(cx2, 2.95, cz2),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32 * 0, arotY, 0)).multiply(
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0.34, 0, 0))),
            new THREE.Vector3(1, 1, 1));
          plaster.add(new THREE.BoxGeometry(sw * 0.98, 0.07, 1.8), m, col, 1);
        }
        // valance along the front edge
        const vx = ax + af.n.x * 0.85, vz = az + af.n.z * 0.85;
        plaster.addBox(3.4, 0.32, 0.06, vx, 2.52, vz, 0xe6dcc2, arotY, 1);
        // two timber poles
        for (const side of [-1, 1]) {
          const px2 = ax + af.t.x * side * 1.55 + af.n.x * 0.55;
          const pz2 = az + af.t.z * side * 1.55 + af.n.z * 0.55;
          timber.addBox(0.13, 2.9, 0.13, px2, 1.45, pz2, 0x6b4a2e, 0, 0.8);
        }
      }

      // ---- timber balcony on the tall buildings
      if (b.h > 10.5) {
        const bf = faces[(Math.floor(r() * 4) + 2) % 4];
        const brotY = Math.atan2(bf.n.x, bf.n.z);
        const bx = b.x + bf.n.x * (bf.off + 0.62), bz = b.z + bf.n.z * (bf.off + 0.62);
        const by = 5.6;
        timber.addBox(3.6, 0.18, 1.24, bx, by, bz, 0x7a5535, brotY, 0.9);
        timber.addBox(3.6, 0.1, 0.1, bx + bf.n.x * 0.55, by + 1.02, bz + bf.n.z * 0.55, 0x8a6240, brotY, 1);
        for (let i = -1; i <= 1; i++) {
          const ox = bf.t.x * i * 1.5, oz = bf.t.z * i * 1.5;
          timber.addBox(0.1, 1.0, 0.1, bx + ox + bf.n.x * 0.55, by + 0.55, bz + oz + bf.n.z * 0.55, 0x7a5535, 0, 1);
          timber.addBox(0.1, 1.0, 0.1, bx + ox, by + 0.55, bz + oz, 0x6b4a2e, 0, 1);
        }
      }

      // ---- external timber stair on some buildings
      if (r() > 0.55) {
        const sf = faces[Math.floor(r() * 4)];
        const srotY = Math.atan2(sf.n.x, sf.n.z);
        const sx = b.x + sf.n.x * (sf.off + 0.7), sz = b.z + sf.n.z * (sf.off + 0.7);
        const steps = 8, rise = 0.32, run = 0.44;
        for (let i = 0; i < steps; i++) {
          const yy = 0.16 + i * rise;
          const back = (steps - 1 - i) * run;
          timber.addBox(1.5, 0.14, run + 0.06,
            sx + sf.t.x * back, yy, sz + sf.t.z * back, 0x7a5535, srotY, 0.9);
        }
        for (let i = 0; i < 5; i++) {
          const hh = (i + 1) * (steps * rise / 5);
          const back = (steps - 1 - i * 1.4) * run;
          this.addCollider(1.5, hh, 1.9, sx + sf.t.x * back, hh / 2, sz + sf.t.z * back);
        }
      }

      this.roofSpots.push(new THREE.Vector3(b.x, b.h + 1.4, b.z));
    }

    // ---- crates and low cover around the plaza
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, rad = 9 + r() * 16;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (Math.hypot(x, z) < 7) continue;
      const s = 1.4 + r() * 1.6;
      const rot = r() * 3;
      const timberCrate = r() > 0.45;
      if (timberCrate) {
        // timber crate: plank body, darker frame, lighter lid
        timber.addBox(s, s, s, x, s / 2, z, 0x8a6440, rot, 0.5);
        timber.addBox(s * 1.04, 0.14, s * 1.04, x, s - 0.07, z, 0xa07c50, rot, 0.6);
        timber.addBox(s * 1.02, 0.12, s * 1.02, x, 0.12, z, 0x6d4d31, rot, 0.6);
        for (const side of [-1, 1]) {
          timber.addBox(0.12, s * 0.94, s * 1.02, x + Math.cos(rot) * side * s * 0.46, s / 2, z - Math.sin(rot) * side * s * 0.46, 0x6d4d31, rot, 0.6);
        }
      } else {
        // stone block: chamfered look from an inset top, a capstone lip and a band
        stone.addBox(s, s, s, x, s / 2, z, 0x9c8668, rot, 0.5);
        stone.addBox(s * 0.94, 0.16, s * 0.94, x, s + 0.04, z, 0xb59e7c, rot, 0.6);
        stone.addBox(s * 1.05, 0.14, s * 1.05, x, s * 0.52, z, 0x857052, rot, 0.6);
        stone.addBox(s * 1.02, 0.16, s * 1.02, x, 0.08, z, 0x7d6a4e, rot, 0.6);
      }
      this.addCollider(s, s + 0.2, s, x, (s + 0.2) / 2, z);
    }

    // ---- distant ridges: silhouette cones so the horizon reads as a valley
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + r() * 0.14;
      const rad = 300 + r() * 150;
      const h = 34 + r() * 74;
      const cone = new THREE.ConeGeometry(90 + r() * 90, h, 9 + Math.floor(r() * 4), 1);
      const mm = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(a) * rad, h / 2 - 6, Math.sin(a) * rad),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 3, 0)),
        new THREE.Vector3(1, 1, 1));
      stone.add(cone, mm, 0xa08a72, 0.03);
    }

    // ---- rooftop clutter: tanks, vents, awnings, balconies. This is what makes a box read as a building.
    for (const b of blocks) {
      const top = b.h + 0.5;
      const rotM = (px, py, pz) => new THREE.Matrix4().compose(
        new THREE.Vector3(px, py, pz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, b.rot, 0)),
        new THREE.Vector3(1, 1, 1));
      // water tank
      if (r() > 0.45) {
        const tx = (r() - 0.5) * b.w * 0.5, tz = (r() - 0.5) * b.d * 0.5;
        const tank = new THREE.CylinderGeometry(0.85, 0.85, 1.5, 10);
        stone.add(tank, rotM(b.x + tx, top + 1.1, b.z + tz), 0x5d5f63, 0.5);
        const legs = new THREE.CylinderGeometry(0.07, 0.07, 0.8, 4);
        stone.add(legs, rotM(b.x + tx, top + 0.4, b.z + tz), 0x3d3f42, 0.8);
      }
      // vent box
      if (r() > 0.5) {
        stone.addBox(1.2, 0.7, 1.0, b.x + (r() - 0.5) * b.w * 0.6, top + 0.35, b.z + (r() - 0.5) * b.d * 0.6, 0x6a6b6e, b.rot, 0.6);
      }
      // balcony on the plaza-facing side
      if (r() > 0.55) {
        const by = 3.2 + r() * (b.h - 5);
        const off = b.d / 2 + 0.5;
        const bx = b.x + Math.sin(b.rot) * off * (Math.cos(b.rot) > 0 ? 1 : -1);
        const bz = b.z + Math.cos(b.rot) * off * (Math.cos(b.rot) > 0 ? 1 : -1);
        roof.addBox(3.0, 0.16, 1.1, bx, by, bz, 0x6d503a, b.rot, 0.7);
        // railing
        for (let k = -1; k <= 1; k++) {
          plaster.addBox(0.06, 0.7, 0.06, bx + Math.cos(b.rot) * k * 1.3, by + 0.4, bz - Math.sin(b.rot) * k * 1.3, 0x4a3a2c, b.rot, 1);
        }
        plaster.addBox(3.0, 0.06, 0.06, bx, by + 0.75, bz + 0.5, 0x4a3a2c, b.rot, 1);
      }
      // awning over a doorway
      if (r() > 0.6) {
        const off = b.d / 2 + 0.3;
        const ax = b.x + Math.sin(b.rot) * off * (Math.cos(b.rot) > 0 ? 1 : -1);
        const az = b.z + Math.cos(b.rot) * off * (Math.cos(b.rot) > 0 ? 1 : -1);
        roof.addBox(2.6, 0.1, 1.2, ax, 3.0, az, r() > 0.5 ? 0x8e4b34 : 0x4b6a5a, b.rot, 0.8);
      }
      // doorway
      const dOff = b.d / 2 + 0.07;
      const dx2 = b.x + Math.sin(b.rot) * dOff * (Math.cos(b.rot) > 0 ? 1 : -1);
      const dz2 = b.z + Math.cos(b.rot) * dOff * (Math.cos(b.rot) > 0 ? 1 : -1);
      const dg = new THREE.PlaneGeometry(1.2, 2.3);
      const dm = new THREE.Matrix4().compose(new THREE.Vector3(dx2, 1.15, dz2),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, b.rot + (Math.cos(b.rot) > 0 ? 0 : Math.PI), 0)),
        new THREE.Vector3(1, 1, 1));
      glass.add(dg, dm, 0x14100d, 1);
    }

    // ---- market stalls on the west side of the plaza
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * 0.62 + i * 0.17;
      const rad = 13.5 + (i % 2) * 2.2;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      const rot = -a;
      // four posts
      for (const [dx, dz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
        stone.addBox(0.14, 2.9, 0.14, x + Math.cos(rot) * dx - Math.sin(rot) * dz, 1.45, z + Math.sin(rot) * dx + Math.cos(rot) * dz, 0x6a5540, rot, 1);
      }
      // one canopy box with a striped texture, plus a valance strip at the front
      const canopy = i % 2 ? awnB : awnA;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, 0));
      const cm = new THREE.Matrix4().compose(new THREE.Vector3(x, 2.82, z), q, new THREE.Vector3(1, 1, 1));
      canopy.add(new THREE.BoxGeometry(3.2, 0.14, 2.7), cm, 0xffffff, 0.34);
      // gold ridge cap along the middle
      stone.addBox(3.24, 0.08, 0.16, x, 2.92, z, 0xc9a24a, rot, 0.8);
      // valance hanging off the front edge
      const vOff = 1.32;
      canopy.add(new THREE.BoxGeometry(3.2, 0.32, 0.06),
        new THREE.Matrix4().compose(
          new THREE.Vector3(x + Math.sin(rot) * vOff, 2.62, z + Math.cos(rot) * vOff), q, new THREE.Vector3(1, 1, 1)),
        0xffffff, 0.34);
      // counter
      plaster.addBox(2.4, 0.9, 1.2, x, 0.45, z + Math.cos(rot) * 0.8, 0x7d6144, rot, 0.6);
      this.addCollider(2.4, 0.9, 1.2, x, 0.45, z + Math.cos(rot) * 0.8);
      // crates of goods
      stone.addBox(0.5, 0.5, 0.5, x + 0.6, 0.25, z - 0.9, 0x8a6a3f, rot, 1);
    }

    // ---- castle wall with a corner tower on the east side
    const wallX = 30.5;
    for (let z = -22; z <= 22; z += 4.4) {
      stone.addBox(1.8, 7.0, 4.2, wallX, 3.5, z, 0x7f7260, 0, 0.12);
      this.addCollider(1.8, 7.0, 4.2, wallX, 3.5, z);
      // crenellations
      for (const off of [-1.2, 1.2]) {
        stone.addBox(2.2, 1.0, 1.2, wallX, 7.5, z + off, 0x8a7c69, 0, 0.3);
      }
    }
    // round tower at the north corner of the wall
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.0, 15, 16),
      new THREE.MeshStandardMaterial({ map: this.tex.stone, bumpMap: this.tex.bump.stone, bumpScale: 0.16, color: 0x9c8f7c, roughness: 0.9 }));
    tw.position.set(wallX, 7.5, 24); tw.castShadow = true; tw.receiveShadow = true;
    this.scene.add(tw);
    this.addCollider(9, 15, 9, wallX, 7.5, 24);
    const twRoof = new THREE.Mesh(new THREE.ConeGeometry(5.4, 4.6, 16),
      new THREE.MeshStandardMaterial({ map: this.tex.roof, bumpMap: this.tex.bump.roof, bumpScale: 0.1, color: 0x9a5436, roughness: 0.85 }));
    twRoof.position.set(wallX, 17.3, 24); twRoof.castShadow = true;
    this.scene.add(twRoof);
    // arrow slits
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      glass.add(new THREE.PlaneGeometry(0.4, 1.2),
        new THREE.Matrix4().compose(new THREE.Vector3(wallX + Math.cos(a) * 4.5, 10.5, 24 + Math.sin(a) * 4.5),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(Math.cos(a), Math.sin(a)), 0)), new THREE.Vector3(1, 1, 1)), 0x120d08, 1);
    }

    // ---- the wheel and the waterfalls on the dam face
    const wheel = new THREE.Group();
    const brassMat = new THREE.MeshStandardMaterial({ color: 0x8a6a34, roughness: 0.5, metalness: 0.35 });
    const WR = 6.2;
    // continuous rim: a band with depth plus a lip on each face
    const band = new THREE.Mesh(new THREE.CylinderGeometry(WR + 0.35, WR + 0.35, 1.5, 40, 1, true), brassMat);
    band.rotation.x = Math.PI / 2; wheel.add(band);
    for (const zz of [-0.78, 0.78]) {
      const lip = new THREE.Mesh(new THREE.TorusGeometry(WR + 0.35, 0.16, 6, 40), brassMat);
      lip.position.z = zz; wheel.add(lip);
    }
    // inner rings so the rim reads as a wheel and not a hoop
    for (const zz of [-0.7, 0.7]) {
      const ir = new THREE.Mesh(new THREE.TorusGeometry(WR * 0.55, 0.1, 5, 32), brassMat);
      ir.position.z = zz; wheel.add(ir);
    }
    // spokes: from the hub out to the rim
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const len = WR - 1.2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, len, 0.26), brassMat);
      const rr = 1.2 + len / 2;
      spoke.position.set(Math.cos(a) * rr, Math.sin(a) * rr, 0);
      spoke.rotation.z = a - Math.PI / 2;
      wheel.add(spoke);
      // paddle at the rim, square to the band
      const bucket = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 1.9), brassMat);
      bucket.position.set(Math.cos(a) * (WR + 0.1), Math.sin(a) * (WR + 0.1), 0.45);
      bucket.rotation.z = a;
      wheel.add(bucket);
    }
    // hub and axle through to the dam
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 3.4, 14), brassMat);
    hub.rotation.x = Math.PI / 2; wheel.add(hub);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 6.5, 10),
      new THREE.MeshStandardMaterial({ color: 0x5f5346, roughness: 0.7, metalness: 0.3 }));
    axle.rotation.x = Math.PI / 2; axle.position.z = -2.6; wheel.add(axle);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 3.6, 6), brassMat);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(Math.cos(a) * 1.0, Math.sin(a) * 1.0, 0);
      wheel.add(bolt);
    }
    wheel.position.set(-19, 8.5, damZ + 7.4);
    wheel.castShadow = true;
    this.scene.add(wheel);
    this.animated.push((t) => { wheel.rotation.z = -t * 0.22; });

    // waterfalls: a lip, three scrolling sheets at different depths, an aerated
    // base band and mist. A single flat sheet read as a painted rectangle.
    const fallTop = 24.4;
    const sheets = [];
    for (const fx of [-6.4, 0, 6.4]) {
      // stone lip the water spills over, with the rounded water roll on top of it
      stone.addBox(6.8, 0.6, 1.4, fx, fallTop, damZ + 6.7, 0x8a7d69, 0, 0.4);
      const rollMat = new THREE.MeshStandardMaterial({ color: 0xcfdfe4, roughness: 0.3, metalness: 0.05,
        emissive: 0x24454d, emissiveIntensity: 0.12 });
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 6.4, 10), rollMat);
      roll.rotation.z = Math.PI / 2;
      roll.position.set(fx, fallTop + 0.28, damZ + 7.1);
      this.scene.add(roll);

      // three layers: body, sheen, streaks. different scroll speeds give it depth
      const layer = (w, zOff, opacity, speed, rep, color, additive, height = 24.2, yc = 12.3) => {
        const tex = this.tex.fall.clone();
        tex.repeat.set(rep[0], rep[1]);
        // mirrored wrap: the tile's top and bottom rows are the same row, so the
        // scrolling seam can never show as a hard line across the fall
        tex.wrapT = THREE.MirroredRepeatWrapping;
        // no mipmaps: minified across the wrap seam they produced a hard line
        tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
        tex.needsUpdate = true;
        const mat = new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, height), mat);
        m.position.set(fx, yc, damZ + 6.3 + zOff);
        this.scene.add(m);
        sheets.push({ tex, speed });
        return m;
      };
      // the body is opaque: the dam's mortar courses were reading straight through
      // the translucent sheet as a hard dark line across both falls
      // every sheet runs below the waterline so no sheet edge sits in mid air
      layer(5.8, 0.00, 1.0, 0.42, [1.2, 1.0], 0xa9c8d2, false, 26.2, 11.4);
      layer(5.2, 0.16, 0.30, 0.78, [1.6, 1.0], 0xd7e8ee, true, 27.0, 11.8);
      layer(4.2, 0.30, 0.24, 1.25, [2.2, 1.0], 0xeaf6fa, true, 27.5, 12.1);

      // aerated white band where it hits the channel
      const aer = this.tex.fall.clone(); aer.repeat.set(2.4, 3.4); aer.wrapT = THREE.MirroredRepeatWrapping; aer.needsUpdate = true;
      const aerMat = new THREE.MeshBasicMaterial({ map: aer, color: 0xeaf7fb, transparent: true,
        opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const aerM = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 4.8), aerMat);
      aerM.position.set(fx, 2.3, damZ + 6.5);
      this.scene.add(aerM);
      sheets.push({ tex: aer, speed: 1.9 });

      // foam on the water surface
      const foamTex = this.tex.fall.clone(); foamTex.repeat.set(2, 2); foamTex.wrapT = THREE.MirroredRepeatWrapping; foamTex.needsUpdate = true;
      const foam = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 5.0),
        new THREE.MeshBasicMaterial({ map: foamTex, color: 0xe6f4f8, transparent: true, opacity: 0.34,
          blending: THREE.AdditiveBlending, depthWrite: false }));
      foam.rotation.x = -Math.PI / 2;
      foam.position.set(fx, 0.12, damZ + 9.8);
      this.scene.add(foam);
      sheets.push({ tex: foamTex, speed: 0.25 });

      // mist: soft billboards drifting up off the plunge pool
      const puffs = [];
      for (let i = 0; i < 6; i++) {
        const mat = new THREE.SpriteMaterial({ map: this.tex.glow, color: 0xdfeef2, transparent: true,
          opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false });
        const sp = new THREE.Sprite(mat);
        sp.position.set(fx + (Math.random() - 0.5) * 7, 0.5 + Math.random() * 1.6, damZ + 8.5 + Math.random() * 3.5);
        const sx = 5.5 + Math.random() * 3.0;
        sp.scale.set(sx, sx * 0.55, 1);
        sp.userData = { vy: 0.25 + Math.random() * 0.35, ph: Math.random() * 6.28, sc: sx, top: 3.0 };
        this.scene.add(sp);
        puffs.push(sp);
      }
      this.animated.push((t, dt) => {
        for (const sp of puffs) {
          const d = sp.userData;
          sp.position.y += d.vy * dt;
          if (sp.position.y > d.top) sp.position.y = 0.4;
          // fades out with height so it stays a low haze, not a column
          const h = (sp.position.y - 0.4) / (d.top - 0.4);
          sp.material.opacity = Math.max(0, 0.16 * (1 - h) * (0.75 + 0.25 * Math.sin(t * 0.7 + d.ph)));
          const g = d.sc * (1 + 0.1 * Math.sin(t * 0.45 + d.ph));
          sp.scale.set(g, g * 0.55, 1);
        }
      });
    }
    this.animated.push((t) => {
      for (const sh of sheets) sh.tex.offset.y = -t * sh.speed;
    });

    // ---- palms around the plaza and along the streets
    const palmSpots = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + r() * 0.2;
      const rad = 20 + r() * 26;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      const rr = Math.hypot(x, z);
      if (rr > 19 && rr < 28.5) continue;
      if (clearOf(x, z, 1)) continue;
      if (blocks.some(b => Math.abs(b.x - x) < b.w * 0.6 && Math.abs(b.z - z) < b.d * 0.6)) continue;
      palmSpots.push([x, z]);
    }
    // a frond: a tapering strip that bends over under its own weight
    const frondGeo = (len, w0, w1, droop) => {
      const segs = 7, pos = [], idx = [], nor = [], uv = [];
      let y = 0, z = 0, ang = 0.62;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs, halfW = w0 * (1 - t) + w1 * t;
        pos.push(-halfW, y, z, halfW, y, z);
        nor.push(0, 1, 0, 0, 1, 0);
        uv.push(0, t, 1, t);
        if (i < segs) {
          const step = len / segs;
          z += Math.cos(ang) * step; y += Math.sin(ang) * step; ang -= droop;
        }
      }
      for (let i = 0; i < segs; i++) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      return g;
    };

    for (const [x, z] of palmSpots) {
      const hgt = 6 + r() * 4;
      // curved trunk: short segments leaning more as they rise
      const leanA = r() * Math.PI * 2, leanAmt = 0.5 + r() * 0.7;
      const segs = 6;
      let tx = x, tz = z, ty = 0;
      for (let i = 0; i < segs; i++) {
        const segH = hgt / segs;
        const bend = (i / segs) * leanAmt;
        const dx = Math.cos(leanA) * bend * segH * 0.5;
        const dz = Math.sin(leanA) * bend * segH * 0.5;
        const rad0 = 0.3 - i * 0.035, rad1 = 0.3 - (i + 1) * 0.035;
        const g = new THREE.CylinderGeometry(rad1, rad0, segH, 6);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(tx + dx / 2, ty + segH / 2, tz + dz / 2),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(leanA) * bend * 0.25, 0, -Math.cos(leanA) * bend * 0.25)),
          new THREE.Vector3(1, 1, 1));
        plaster.add(g, m, i % 2 ? 0x6a523c : 0x775c42, 0.6);
        tx += dx; tz += dz; ty += segH;
      }
      const crown = new THREE.Vector3(tx, ty, tz);
      // crown of drooping fronds
      const nf = 9;
      for (let f = 0; f < nf; f++) {
        const ang = (f / nf) * Math.PI * 2 + r() * 0.25;
        const len = 2.2 + r() * 0.9;
        const g = frondGeo(len, 0.28, 0.04, 0.3 + r() * 0.1);
        const m = new THREE.Matrix4().compose(
          crown,
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ang, 0)),
          new THREE.Vector3(1, 1, 1));
        plaster.add(g, m, f % 3 === 0 ? 0x55743e : 0x47622f, 1);
      }
      // a few dates under the crown
      for (let d = 0; d < 4; d++) {
        const da = r() * Math.PI * 2;
        const g = new THREE.SphereGeometry(0.13, 5, 4);
        plaster.add(g, new THREE.Matrix4().makeTranslation(
          crown.x + Math.cos(da) * 0.34, crown.y - 0.35 - r() * 0.2, crown.z + Math.sin(da) * 0.34), 0xa8762f, 1);
      }
    }

    // ---- power poles + sagging wires down the main street
    const polePts = [];
    for (let i = 0; i < 6; i++) {
      const z = 26 - i * 11;
      const x = (i % 2 === 0 ? 1 : -1) * (12 + (i % 3));
      stone.add(new THREE.CylinderGeometry(0.13, 0.17, 8.5, 6), new THREE.Matrix4().makeTranslation(x, 4.25, z), 0x5b4a3a, 0.8);
      stone.addBox(1.7, 0.1, 0.1, x, 8.0, z, 0x4a3c2f, 0, 1);
      polePts.push(new THREE.Vector3(x, 8.0, z));
    }
    const wireMat = new THREE.LineBasicMaterial({ color: 0x2b2620, transparent: true, opacity: 0.75 });
    for (let i = 0; i < polePts.length - 1; i++) {
      const a = polePts[i], bpt = polePts[i + 1];
      const pts = [];
      for (let t = 0; t <= 8; t++) {
        const k = t / 8;
        pts.push(new THREE.Vector3(
          a.x + (bpt.x - a.x) * k,
          a.y + (bpt.y - a.y) * k - Math.sin(k * Math.PI) * 0.9,
          a.z + (bpt.z - a.z) * k));
      }
      this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
    }

    // curbs join the stone batch
    if (!curb.empty) {
      const curbMesh = new THREE.Mesh(curb.build(), new THREE.MeshStandardMaterial({ map: this.tex.stone, bumpMap: this.tex.bump.stone, bumpScale: 0.12, vertexColors: true, roughness: 0.92 }));
      curbMesh.receiveShadow = true; curbMesh.castShadow = true;
      this.scene.add(curbMesh);
    }

    // ---- build meshes
    const mkMesh = (builder, mat, shadow = true) => {
      if (builder.empty) return null;
      const m = new THREE.Mesh(builder.build(), mat);
      m.castShadow = shadow; m.receiveShadow = shadow;
      this.scene.add(m);
      return m;
    };
    const plasterTex = this.tex.plaster;
    mkMesh(plaster, new THREE.MeshStandardMaterial({ map: plasterTex, bumpMap: this.tex.bump.plaster, bumpScale: 0.16, vertexColors: true, roughness: 0.92 }));
    mkMesh(roof, new THREE.MeshStandardMaterial({ map: this.tex.roof, bumpMap: this.tex.bump.roof, bumpScale: 0.12, vertexColors: true, roughness: 0.85 }));
    mkMesh(stone, new THREE.MeshStandardMaterial({ map: this.tex.stone, bumpMap: this.tex.bump.stone, bumpScale: 0.14, vertexColors: true, roughness: 0.95 }));
    mkMesh(glass, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false);
    // timber gets its own plank map now: every crate, balcony and door surround used
    // to be textured with the plaster, which is why wood read as pale stone
    mkMesh(timber, new THREE.MeshStandardMaterial({ map: this.tex.wood, bumpMap: this.tex.bump.wood, bumpScale: 0.1, vertexColors: true, roughness: 0.95 }));
    mkMesh(awnA, new THREE.MeshStandardMaterial({ map: this.tex.canopyA, vertexColors: true, roughness: 0.9 }));
    mkMesh(awnB, new THREE.MeshStandardMaterial({ map: this.tex.canopyB, vertexColors: true, roughness: 0.9 }));

    this.buildNode();
    this.buildSky();
  }

  buildNode() {
    const grp = new THREE.Group();
    const R = CONFIG.nodeRadius + 1.6;
    const brass = new THREE.MeshStandardMaterial({ color: 0x8f6f38, roughness: 0.55, metalness: 0.28 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x454b52, roughness: 0.62, metalness: 0.22 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: this.tex.stone, bumpMap: this.tex.bump.stone, bumpScale: 0.12, color: 0xada08b, roughness: 0.85 });
    const hazard = new THREE.MeshStandardMaterial({ color: 0xb08a2c, roughness: 0.75, metalness: 0.15 });

    // stepped platform: three discs, brass rims
    const steps = [[R + 2.6, 0.28], [R + 1.2, 0.30], [R, 0.34]];
    let y = 0;
    for (const [r, h] of steps) {
      const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.25, h, 48), stoneMat);
      d.position.y = y + h / 2; d.receiveShadow = true; d.castShadow = true;
      grp.add(d);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 6, 56), brass);
      rim.rotation.x = -Math.PI / 2; rim.position.y = y + h;
      grp.add(rim);
      this.addCollider(r * 1.86, h + 0.02, r * 1.86, 0, y + h / 2, 0);
      y += h;
    }
    const topY = y;

    // hazard-striped edge ring
    const segs = 28;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const w = (Math.PI * 2 * R) / segs * 0.94;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, 0.34), i % 2 ? hazard : darkMetal);
      m.position.set(Math.cos(a) * (R - 0.2), topY + 0.03, Math.sin(a) * (R - 0.2));
      m.rotation.y = -a;
      grp.add(m);
    }

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.45, R - 0.45, 0.06, 48), stoneMat);
    deck.position.y = topY + 0.02; deck.receiveShadow = true;
    grp.add(deck);

    // radial spokes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(R * 0.8, 0.04, 0.12), brass);
      sp.position.set(Math.cos(a) * (R * 0.55), topY + 0.012, Math.sin(a) * (R * 0.55));
      sp.rotation.y = -a;
      grp.add(sp);
    }

    // four posts with emissive caps
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = Math.cos(a) * (R - 1.1), pz = Math.sin(a) * (R - 1.1);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.1, 8), darkMetal);
      post.position.set(px, topY + 1.05, pz); post.castShadow = true;
      grp.add(post);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.26, 8), brass);
      head.position.set(px, topY + 2.19, pz);
      grp.add(head);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.07, 10), new THREE.MeshBasicMaterial({ color: PALETTE.node, toneMapped: false }));
      cap.position.set(px, topY + 2.36, pz);
      grp.add(cap);
    }

    // central emitter: brass drum + light column
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.15, 0.9, 16), brass);
    drum.position.y = topY + 0.45; drum.castShadow = true;
    grp.add(drum);
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 16),
      new THREE.MeshBasicMaterial({ color: 0x9ffff2, toneMapped: false }));
    emitter.position.y = topY + 1.05;
    grp.add(emitter);

    const beamMat = new THREE.MeshBasicMaterial({ color: PALETTE.node, transparent: true, opacity: 0.1,
      toneMapped: false, side: THREE.DoubleSide, depthWrite: false });
    // a low haze that dies out by about 4 m, not a column to the sky
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 3.6, 2.2, 20, 1, true), beamMat);
    beam.position.y = topY + 1.1;
    grp.add(beam);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.2, 2.6, 16, 1, true), beamMat.clone());
    inner.material.opacity = 0.06;
    inner.position.y = topY + 3.0;
    grp.add(inner);
    // soft glow pooled on the ground around the platform
    const glowTex = this.tex.glow.clone(); glowTex.needsUpdate = true;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(16, 16),
      new THREE.MeshBasicMaterial({ map: glowTex, color: PALETTE.node, transparent: true, opacity: 0.3,
        blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = 0.12;
    grp.add(pool);

    const ringMat = new THREE.MeshBasicMaterial({ color: PALETTE.node, toneMapped: false, transparent: true, opacity: 0.85 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R - 0.55, 0.08, 6, 72), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = topY + 0.16;
    grp.add(ring);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.05, 6, 44),
      new THREE.MeshBasicMaterial({ color: 0x9ffff2, toneMapped: false, transparent: true, opacity: 0.65 }));
    halo.position.y = topY + 2.9; halo.rotation.x = Math.PI / 2.6;
    grp.add(halo);

    const light = new THREE.PointLight(PALETTE.node, 16, 34, 2);
    light.position.set(0, topY + 2, 0);
    grp.add(light);

    this.scene.add(grp);
    this.node = { group: grp, core: emitter, halo, ring, beam, light, ringMat };
    this.animated.push((t) => {
      emitter.rotation.y = t * 0.6;
      halo.rotation.z = t * 0.4;
      const pulse = 0.5 + Math.sin(t * 1.8) * 0.18;
      beamMat.opacity = 0.07 + pulse * 0.06;
      inner.material.opacity = 0.03 + pulse * 0.05;
      ringMat.opacity = 0.6 + pulse * 0.35;
    });
    this.nodeCenter = new THREE.Vector3(0, 0, 0);
    this.nodeTop = topY;
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(400, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(PALETTE.skyTop) },
        upper: { value: new THREE.Color(PALETTE.skyUpper) },
        mid: { value: new THREE.Color(PALETTE.skyMid) },
        horizon: { value: new THREE.Color(PALETTE.skyHorizon) },
        sunDir: { value: new THREE.Vector3(-0.55, 0.24, -0.8).normalize() },
      },
      vertexShader: `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 upper; uniform vec3 mid; uniform vec3 horizon;
        uniform vec3 sunDir; varying vec3 vW;
        void main(){
          vec3 d = normalize(vW);
          float y = clamp(d.y, 0.0, 1.0);
          // four bands, the same ramp the reference sky uses: pale cream at the
          // horizon, then orange, then mauve, then a deep blue zenith. the pale
          // horizon is what the fog colour is matched to.
          vec3 c = horizon;
          c = mix(c, mid,   smoothstep(0.00, 0.26, y));
          c = mix(c, upper, smoothstep(0.24, 0.55, y));
          c = mix(c, top,   smoothstep(0.52, 0.95, y));
          float s = pow(max(dot(d, normalize(sunDir)),0.0), 16.0);
          c += vec3(1.0,0.72,0.42) * s * 0.40;
          float band = smoothstep(0.14,0.0,abs(d.y-0.015));
          c += vec3(1.0,0.66,0.38) * band * 0.12;
          gl_FragColor = vec4(c,1.0);
        }`,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  update(t, dt) {
    for (const f of this.animated) f(t, dt);
  }

  // raycast against collider boxes, returns {point, normal, dist, box} or null
  raycast(origin, dir, maxDist) {
    let best = null;
    const inv = new THREE.Vector3(1 / (dir.x || 1e-6), 1 / (dir.y || 1e-6), 1 / (dir.z || 1e-6));
    for (const b of this.colliders) {
      let tmin = 0, tmax = maxDist, axis = 0, sign = 1;
      for (let i = 0; i < 3; i++) {
        const o = i === 0 ? origin.x : i === 1 ? origin.y : origin.z;
        const d = i === 0 ? inv.x : i === 1 ? inv.y : inv.z;
        const mn = i === 0 ? b.min.x : i === 1 ? b.min.y : b.min.z;
        const mx = i === 0 ? b.max.x : i === 1 ? b.max.y : b.max.z;
        let t1 = (mn - o) * d, t2 = (mx - o) * d;
        let s = -1;
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
        if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) break;
      }
      if (tmin <= tmax && tmin > 0.01 && tmin < (best ? best.dist : maxDist)) {
        const p = origin.clone().addScaledVector(dir, tmin);
        const n = new THREE.Vector3();
        if (axis === 0) n.x = sign; else if (axis === 1) n.y = sign; else n.z = sign;
        best = { point: p, normal: n, dist: tmin, box: b };
      }
    }
    // ground plane
    if (dir.y < -1e-4) {
      const tg = -origin.y / dir.y;
      if (tg > 0.01 && tg < (best ? best.dist : maxDist)) {
        best = { point: new THREE.Vector3(origin.x + dir.x * tg, 0, origin.z + dir.z * tg),
          normal: new THREE.Vector3(0, 1, 0), dist: tg, box: null };
      }
    }
    return best;
  }
}
