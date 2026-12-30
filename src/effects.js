// Particles, tracers and one-off effects. All pooled: no allocation per shot.
import * as THREE from '../vendor/three.module.min.js';
import { PALETTE } from './config.js';

export class Effects {
  constructor(scene, tex) {
    this.scene = scene;
    this.tex = tex;
    this.max = 420;
    this.pos = new Float32Array(this.max * 3);
    this.col = new Float32Array(this.max * 3);
    this.vel = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    this.maxLife = new Float32Array(this.max);
    this.grav = new Float32Array(this.max);
    this.cursor = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(this.max).fill(0.4), 1));
    this.geo = g;
    const mat = new THREE.PointsMaterial({
      map: tex, size: 0.55, vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, opacity: 0.95,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);

    // tracers
    this.tracerMax = 40;
    this.tracerGeo = new THREE.BufferGeometry();
    this.tracerPos = new Float32Array(this.tracerMax * 6);
    this.tracerGeo.setAttribute('position', new THREE.BufferAttribute(this.tracerPos, 3));
    this.tracerGeo.setDrawRange(0, 0);
    this.tracerMesh = new THREE.LineSegments(this.tracerGeo,
      new THREE.LineBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.tracerMesh.frustumCulled = false;
    scene.add(this.tracerMesh);
    this.tracers = [];

    // burst rings
    this.rings = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 6, 40),
        new THREE.MeshBasicMaterial({ color: PALETTE.us, transparent: true, opacity: 0, toneMapped: false }));
      m.visible = false; m.rotation.x = -Math.PI / 2;
      scene.add(m); this.rings.push({ mesh: m, t: 0, team: 'us' });
    }
    this.ringIdx = 0;
  }

  spawn(p, color, vel, life, grav = 0, scale = 1) {
    const i = this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = vel.x; this.vel[i * 3 + 1] = vel.y; this.vel[i * 3 + 2] = vel.z;
    const c = new THREE.Color(color);
    this.col[i * 3] = c.r * scale; this.col[i * 3 + 1] = c.g * scale; this.col[i * 3 + 2] = c.b * scale;
    this.life[i] = life; this.maxLife[i] = life; this.grav[i] = grav;
  }

  jetPuff(p, vel) {
    const dir = new THREE.Vector3((Math.random() - 0.5) * 2, -1 - Math.random(), (Math.random() - 0.5) * 2).multiplyScalar(2.2);
    dir.addScaledVector(vel, -0.15);
    this.spawn(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.25, (Math.random() - 0.5) * 0.5)),
      Math.random() > 0.45 ? 0xffcf8a : 0x9fe8ff, dir, 0.42, -2.5, 0.5);
  }

  brakePuff(p) {
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawn(p.clone().add(new THREE.Vector3(Math.cos(a) * 0.5, (Math.random() - 0.5) * 0.6, Math.sin(a) * 0.5)),
        0xbfeaff, new THREE.Vector3(Math.cos(a) * 4, (Math.random() - 0.3) * 2, Math.sin(a) * 4), 0.34, -1.5, 0.7);
    }
  }

  impact(p, n, color = 0xd8b98a) {
    for (let i = 0; i < 7; i++) {
      const v = n.clone().multiplyScalar(2 + Math.random() * 4)
        .add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3));
      this.spawn(p, color, v, 0.3 + Math.random() * 0.3, -9, 0.6);
    }
  }

  blood(p) {
    for (let i = 0; i < 8; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5);
      this.spawn(p, 0xff7a55, v, 0.3, -8, 0.7);
    }
  }

  tracer(from, to) {
    this.tracers.push({ from: from.clone(), to: to.clone(), t: 0.07 });
  }

  burst(c, team) {
    const r = this.rings[this.ringIdx = (this.ringIdx + 1) % this.rings.length];
    r.mesh.position.copy(c);
    r.mesh.material.color.set(team === 'us' ? PALETTE.us : PALETTE.them);
    r.mesh.visible = true; r.t = 0.55;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      this.spawn(c, team === 'us' ? 0x9ffff2 : 0xffb0a0,
        new THREE.Vector3(Math.cos(a) * 13, 1 + Math.random() * 3, Math.sin(a) * 13), 0.5, -6, 0.9);
    }
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.vel[i * 3 + 1] += this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      // fade by dimming (additive)
      const f = k * k;
      const c0 = this.col[i * 3], c1 = this.col[i * 3 + 1], c2 = this.col[i * 3 + 2];
      const m = Math.max(c0, c1, c2);
      if (m > 0.001) {
        const s = f;
        this.col[i * 3] = c0 * (0.92 + 0.08 * s);
        this.col[i * 3 + 1] = c1 * (0.92 + 0.08 * s);
        this.col[i * 3 + 2] = c2 * (0.92 + 0.08 * s);
        if (k < 0.5) { this.col[i * 3] *= 0.90; this.col[i * 3 + 1] *= 0.90; this.col[i * 3 + 2] *= 0.90; }
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;

    // tracers
    let n = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.t -= dt;
      if (t.t <= 0) { this.tracers.splice(i, 1); continue; }
    }
    for (const t of this.tracers) {
      if (n >= this.tracerMax) break;
      this.tracerPos[n * 6] = t.from.x; this.tracerPos[n * 6 + 1] = t.from.y; this.tracerPos[n * 6 + 2] = t.from.z;
      this.tracerPos[n * 6 + 3] = t.to.x; this.tracerPos[n * 6 + 4] = t.to.y; this.tracerPos[n * 6 + 5] = t.to.z;
      n++;
    }
    this.tracerGeo.setDrawRange(0, n * 2);
    this.tracerGeo.attributes.position.needsUpdate = true;

    for (const r of this.rings) {
      if (r.t <= 0) { r.mesh.visible = false; continue; }
      r.t -= dt;
      const k = 1 - r.t / 0.55;
      r.mesh.scale.setScalar(1 + k * 9);
      r.mesh.material.opacity = (1 - k) * 0.8;
      r.mesh.position.y += dt * 1.2;
    }
  }
}
