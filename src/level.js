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
    const W = CONFIG.worldSize;

    // ---- ground
    const gTex = this.tex.ground.clone();
    gTex.repeat.set(180, 180);
    gTex.needsUpdate = true;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400, 1, 1),
      new THREE.MeshStandardMaterial({ map: gTex, color: 0xffffff, roughness: 0.98, metalness: 0 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // plaza under the node
    const plazaTex = this.tex.stone.clone();
    plazaTex.repeat.set(6, 6);
    plazaTex.needsUpdate = true;
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(16, 40),
      new THREE.MeshStandardMaterial({ map: plazaTex, color: 0xb9a892, roughness: 0.9 }));
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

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
    // spillway channel running into the town
    const chTex = this.tex.stone.clone(); chTex.repeat.set(3, 14); chTex.needsUpdate = true;
    const channel = new THREE.Mesh(new THREE.PlaneGeometry(18, 52),
      new THREE.MeshStandardMaterial({ map: chTex, color: 0x7c7162, roughness: 0.85 }));
    channel.rotation.x = -Math.PI / 2;
    channel.position.set(0, 0.05, damZ + 38);
    this.scene.add(channel);

    // ---- water behind the dam
    const wTex = this.tex.water.clone(); wTex.repeat.set(6, 6); wTex.needsUpdate = true;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(300, 120, 1, 1),
      new THREE.MeshStandardMaterial({ color: PALETTE.water, roughness: 0.16, metalness: 0.65,
        bumpMap: wTex, bumpScale: 0.6, transparent: true, opacity: 0.94 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 14.5, damZ - 62);
    this.scene.add(water);
    this.animated.push((t) => { wTex.offset.set(t * 0.006, t * 0.004); });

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
    const clearOf = (x, z, pad) => clearZones.some(c => Math.hypot(x - c.x, z - c.z) < c.r + pad);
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
            // frame
            const fm = new THREE.Matrix4().compose(new THREE.Vector3(px, ly, pz),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)), new THREE.Vector3(1, 1, 1));
            glass.add(new THREE.PlaneGeometry(1.5, 2.1), fm, 0x2b2018, 1);
            // pane
            const pm = new THREE.Matrix4().compose(
              new THREE.Vector3(px + f.n.x * 0.035, ly, pz + f.n.z * 0.035),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)), new THREE.Vector3(1, 1, 1));
            glass.add(new THREE.PlaneGeometry(1.2, 1.78), pm, lit ? 0xffd9a0 : 0x30251c, 1);
          }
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
      stone.addBox(s, s, s, x, s / 2, z, 0x6f5b45, r() * 3, 0.6);
      this.addCollider(s, s, s, x, s / 2, z);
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

    // ---- palms around the plaza and along the streets
    const palmSpots = [];
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + r() * 0.2;
      const rad = 20 + r() * 26;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (clearOf(x, z, 1)) continue;
      if (blocks.some(b => Math.abs(b.x - x) < b.w * 0.6 && Math.abs(b.z - z) < b.d * 0.6)) continue;
      palmSpots.push([x, z]);
    }
    for (const [x, z] of palmSpots) {
      const hgt = 5 + r() * 3.5;
      const trunk = new THREE.CylinderGeometry(0.16, 0.26, hgt, 6);
      plaster.add(trunk, new THREE.Matrix4().makeTranslation(x, hgt / 2, z), 0x6d5540, 0.5);
      for (let f = 0; f < 7; f++) {
        const ang = (f / 7) * Math.PI * 2 + r() * 0.3;
        const frond = new THREE.PlaneGeometry(0.5, 2.6, 1, 3);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(x + Math.cos(ang) * 0.9, hgt + 0.2, z + Math.sin(ang) * 0.9),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0.9 * Math.sin(ang), -ang, 0.9 * Math.cos(ang))),
          new THREE.Vector3(1, 1, 1));
        plaster.add(frond, m, 0x4f6b3a, 1);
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

    // ---- build meshes
    const mkMesh = (builder, mat, shadow = true) => {
      if (builder.empty) return null;
      const m = new THREE.Mesh(builder.build(), mat);
      m.castShadow = shadow; m.receiveShadow = shadow;
      this.scene.add(m);
      return m;
    };
    const plasterTex = this.tex.plaster;
    mkMesh(plaster, new THREE.MeshStandardMaterial({ map: plasterTex, vertexColors: true, roughness: 0.92 }));
    mkMesh(roof, new THREE.MeshStandardMaterial({ map: this.tex.roof, vertexColors: true, roughness: 0.85 }));
    mkMesh(stone, new THREE.MeshStandardMaterial({ map: this.tex.stone, vertexColors: true, roughness: 0.95 }));
    mkMesh(glass, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), false);

    this.buildNode();
    this.buildSky();
  }

  buildNode() {
    const grp = new THREE.Group();
    const R = CONFIG.nodeRadius + 1.6;
    const brass = new THREE.MeshStandardMaterial({ color: 0xe0b96a, roughness: 0.45, metalness: 0.32, emissive: 0x2a1c06, emissiveIntensity: 0.35 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x454b52, roughness: 0.62, metalness: 0.22 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: this.tex.stone, color: 0x9c8f7c, roughness: 0.85 });
    const hazard = new THREE.MeshStandardMaterial({ color: 0xe8b93c, roughness: 0.7, metalness: 0.2, emissive: 0x3a2a00, emissiveIntensity: 0.4 });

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

    // radial spokes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(R * 0.86, 0.06, 0.3), brass);
      sp.position.set(Math.cos(a) * (R * 0.5), topY + 0.02, Math.sin(a) * (R * 0.5));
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
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: PALETTE.node, toneMapped: false }));
      cap.position.set(px, topY + 2.2, pz);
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

    const beamMat = new THREE.MeshBasicMaterial({ color: PALETTE.node, transparent: true, opacity: 0.2,
      toneMapped: false, side: THREE.DoubleSide, depthWrite: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.5, 30, 18, 1, true), beamMat);
    beam.position.y = topY + 15.5;
    grp.add(beam);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 30, 12, 1, true), beamMat.clone());
    inner.material.opacity = 0.34;
    inner.position.y = topY + 15.5;
    grp.add(inner);

    const ringMat = new THREE.MeshBasicMaterial({ color: PALETTE.node, toneMapped: false, transparent: true, opacity: 0.85 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R - 0.55, 0.08, 6, 72), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = topY + 0.16;
    grp.add(ring);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.05, 6, 44),
      new THREE.MeshBasicMaterial({ color: 0x9ffff2, toneMapped: false, transparent: true, opacity: 0.65 }));
    halo.position.y = topY + 2.9; halo.rotation.x = Math.PI / 2.6;
    grp.add(halo);

    const light = new THREE.PointLight(PALETTE.node, 30, 40, 2);
    light.position.set(0, topY + 2, 0);
    grp.add(light);

    this.scene.add(grp);
    this.node = { group: grp, core: emitter, halo, ring, beam, light, ringMat };
    this.animated.push((t) => {
      emitter.rotation.y = t * 0.6;
      halo.rotation.z = t * 0.4;
      const pulse = 0.5 + Math.sin(t * 1.8) * 0.18;
      beamMat.opacity = 0.14 + pulse * 0.1;
      inner.material.opacity = 0.24 + pulse * 0.14;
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
        horizon: { value: new THREE.Color(PALETTE.skyHorizon) },
        sunDir: { value: new THREE.Vector3(-0.55, 0.24, -0.8).normalize() },
      },
      vertexShader: `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; varying vec3 vW;
        void main(){
          vec3 d = normalize(vW);
          float h = clamp(d.y*1.15+0.06, 0.0, 1.0);
          vec3 c = mix(horizon, top, pow(h,0.62));
          float s = pow(max(dot(d, normalize(sunDir)),0.0), 12.0);
          c += vec3(1.0,0.72,0.42) * s * 0.55;
          float band = smoothstep(0.16,0.0,abs(d.y-0.02));
          c += vec3(1.0,0.62,0.34) * band * 0.22;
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
