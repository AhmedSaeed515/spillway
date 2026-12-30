// Viewmodel: a rifle you can read at a glance, with hands and sleeves, on its own scene so it
// never clips into a wall. Plus the hitscan that fires out of it.
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG } from './config.js';

export class Weapon {
  constructor(camera, fx, viewScene, viewCam, kind = 'rifle') {
    this.camera = camera;
    this.kind = kind;
    this.S = CONFIG.weapons[kind] || CONFIG.weapons.rifle;
    this.bank = {};
    this.fx = fx;
    this.viewScene = viewScene || null;
    this.viewCam = viewCam || camera;
    this.ammo = this.S.magSize;
    this.reserve = this.S.reserve;
    this.reloading = 0;
    this.cool = 0;
    this.kick = 0;
    this.kickVel = 0;
    this.swayX = 0; this.swayY = 0;
    this.buildModel();
  }

  buildModel() {
    const g = new THREE.Group();

    const gunmetal = new THREE.MeshStandardMaterial({ color: 0x6e767e, roughness: 0.42, metalness: 0.34 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa2a9, roughness: 0.32, metalness: 0.42 });
    const polymer = new THREE.MeshStandardMaterial({ color: 0x2f3439, roughness: 0.78, metalness: 0.08 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.95, metalness: 0.02 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xffb35c, emissive: 0xff7a22, emissiveIntensity: 1.6, roughness: 0.5 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x6a5647, roughness: 0.92, metalness: 0.04 });
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x4c5a4a, roughness: 0.95, metalness: 0.02 });
    const skin = new THREE.MeshStandardMaterial({ color: 0x8a6a52, roughness: 0.85 });

    const box = (w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      g.add(m);
      return m;
    };
    const cyl = (r1, r2, len, x, y, z, mat, rx = Math.PI / 2, ry = 0) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 12), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      g.add(m);
      return m;
    };

    const limb = (from, to, r1, r2, mat) => {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
      const dir = b.clone().sub(a);
      const len = dir.length();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 10), mat);
      m.position.copy(a).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      g.add(m);
      return m;
    };

    // ---- receiver group: the shape of the thing
    box(0.085, 0.10, 0.30, 0, 0, 0.02, gunmetal);                 // upper receiver
    box(0.078, 0.055, 0.26, 0, -0.065, 0.0, polymer);              // lower receiver
    box(0.05, 0.022, 0.44, 0, 0.072, -0.06, steel);                // top rail
    for (let i = 0; i < 9; i++) box(0.052, 0.012, 0.018, 0, 0.082, -0.24 + i * 0.045, gunmetal); // rail teeth

    // handguard with vents
    box(0.072, 0.082, 0.26, 0, 0.0, -0.34, polymer);
    for (let i = 0; i < 4; i++) {
      box(0.082, 0.016, 0.05, 0, 0.012, -0.44 + i * 0.062, gunmetal);
      box(0.03, 0.03, 0.028, 0.043, 0.0, -0.44 + i * 0.062, rubber);
      box(0.03, 0.03, 0.028, -0.043, 0.0, -0.44 + i * 0.062, rubber);
    }
    // barrel + muzzle brake
    cyl(0.019, 0.019, 0.26, 0, 0.012, -0.56, steel);
    cyl(0.032, 0.032, 0.075, 0, 0.012, -0.70, gunmetal);
    box(0.07, 0.014, 0.05, 0, 0.012, -0.70, rubber);
    // gas block + front sight
    box(0.03, 0.045, 0.05, 0, 0.05, -0.47, gunmetal);
    box(0.008, 0.05, 0.012, 0, 0.10, -0.47, steel);
    // rear sight aperture
    box(0.05, 0.012, 0.03, 0, 0.10, 0.03, gunmetal);
    box(0.012, 0.028, 0.014, 0.018, 0.115, 0.03, steel);
    box(0.012, 0.028, 0.014, -0.018, 0.115, 0.03, steel);
    // ejection port + charging handle
    box(0.012, 0.032, 0.075, 0.045, 0.028, 0.06, rubber);
    box(0.05, 0.014, 0.02, 0.03, 0.05, 0.16, steel);
    // magazine, angled forward at the bottom
    box(0.052, 0.145, 0.075, 0, -0.15, -0.03, polymer, 0.22);
    box(0.056, 0.02, 0.08, 0, -0.222, -0.048, rubber, 0.22);
    // pistol grip + trigger guard
    box(0.048, 0.135, 0.07, 0, -0.135, 0.13, polymer, -0.30);
    box(0.016, 0.05, 0.075, 0, -0.085, 0.075, gunmetal);
    box(0.05, 0.008, 0.02, 0, -0.05, 0.10, steel);
    // stock
    box(0.05, 0.085, 0.20, 0, 0.01, 0.30, polymer);
    box(0.055, 0.05, 0.10, 0, 0.055, 0.33, polymer);
    box(0.06, 0.10, 0.03, 0, 0.01, 0.405, rubber);
    // accent strip
    box(0.012, 0.012, 0.20, 0.042, -0.02, -0.32, accent);

    // ---- right hand on the grip
    const rh = new THREE.Group();
    rh.position.set(0.005, -0.145, 0.125);
    const palmR = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.10, 0.085), glove);
    palmR.position.set(0.012, 0, -0.01);
    rh.add(palmR);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.022, 0.028), glove);
      f.position.set(-0.005, 0.028 - i * 0.026, -0.055);
      f.rotation.x = 0.5;
      rh.add(f);
    }
    const thumbR = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.055, 0.03), glove);
    thumbR.position.set(-0.035, 0.03, 0.005);
    thumbR.rotation.z = 0.5;
    rh.add(thumbR);
    g.add(rh);

    // right forearm + sleeve, drawn from the grip down out of frame
    limb([0.02, -0.16, 0.17], [0.14, -0.52, 0.31], 0.038, 0.05, skin);
    limb([0.14, -0.52, 0.31], [0.24, -0.80, 0.44], 0.054, 0.066, sleeve);
    limb([0.132, -0.50, 0.30], [0.148, -0.545, 0.325], 0.06, 0.06, rubber);

    // ---- left hand on the handguard
    const lh = new THREE.Group();
    lh.position.set(-0.02, -0.06, -0.36);
    const palmL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.095, 0.10), glove);
    palmL.position.set(-0.022, 0, 0);
    lh.add(palmL);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.021, 0.026), glove);
      f.position.set(0.012, 0.03 - i * 0.024, -0.02);
      f.rotation.z = -0.35;
      lh.add(f);
    }
    const thumbL = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.05, 0.03), glove);
    thumbL.position.set(0.0, -0.045, 0.03);
    thumbL.rotation.z = -0.4;
    lh.add(thumbL);
    g.add(lh);

    limb([-0.03, -0.10, -0.35], [-0.13, -0.46, -0.18], 0.036, 0.048, skin);
    limb([-0.13, -0.46, -0.18], [-0.23, -0.74, -0.04], 0.052, 0.064, sleeve);
    limb([-0.124, -0.44, -0.185], [-0.14, -0.485, -0.172], 0.058, 0.058, rubber);

    // ---- muzzle
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.012, -0.76);
    g.add(this.muzzle);

    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.flash = new THREE.Group();
    const star = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), flashMat);
    this.flash.add(star);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 8, 1, true), flashMat);
    cone.rotation.x = -Math.PI / 2;
    cone.position.z = -0.12;
    this.flash.add(cone);
    this.flash.position.copy(this.muzzle.position);
    g.add(this.flash);
    this.flashMat = flashMat;

    g.position.set(0.255, -0.235, -0.40);
    g.rotation.set(0.02, 0.10, 0.015);
    this.group = g;
    this.basePos = g.position.clone();
    this.adsPos = new THREE.Vector3(0.0, -0.135, -0.30);

    if (this.viewScene) this.viewScene.add(g);
    else this.camera.add(g);

    const key = new THREE.PointLight(0xffe2c0, 2.6, 2.4, 2);
    key.position.set(0.4, 0.25, 0.35);
    if (this.viewScene) this.viewScene.add(key);
    else this.camera.add(key);
  }

  setKind(kind) {
    if (kind === this.kind) return;
    this.bank[this.kind] = { ammo: this.ammo, reserve: this.reserve };
    this.kind = kind;
    this.S = CONFIG.weapons[kind] || CONFIG.weapons.rifle;
    const b = this.bank[kind];
    this.ammo = b ? b.ammo : this.S.magSize;
    this.reserve = b ? b.reserve : this.S.reserve;
    this.reloading = 0; this.cool = 0; this.kick = 0;
    if (this.group && this.group.parent) this.group.parent.remove(this.group);
    this.buildModel();
  }

  startReload() {
    if (this.reloading > 0 || this.ammo >= this.S.magSize || this.reserve <= 0) return;
    this.reloading = this.S.reloadTime;
  }

  update(dt, player) {
    if (this.cool > 0) this.cool -= dt;
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        const take = Math.min(this.S.magSize - this.ammo, this.reserve);
        this.ammo += take; this.reserve -= take; this.reloading = 0;
      }
    }
    this.kickVel += -this.kick * 165 * dt;
    this.kickVel *= 1 - Math.min(1, dt * 16);
    this.kick += this.kickVel * dt;

    const speed = Math.hypot(player.vel.x, player.vel.z);
    this.swayX += (Math.sin(player.bob) * 0.012 * Math.min(1, speed / 8) - this.swayX) * Math.min(1, dt * 8);
    this.swayY += (Math.cos(player.bob * 2) * 0.01 * Math.min(1, speed / 8) - this.swayY) * Math.min(1, dt * 8);

    const ads = player.adsAmt;
    const asp = this.camera.aspect || 1.6;
    const sc = THREE.MathUtils.clamp(0.52 + asp * 0.14, 0.56, 0.8);
    this.group.scale.setScalar(sc);

    const target = this.basePos.clone().lerp(this.adsPos, ads);
    const rl = this.reloading > 0 ? 1 - this.reloading / this.S.reloadTime : 0;
    const reloadDip = this.reloading > 0 ? Math.sin(rl * Math.PI) * 0.15 : 0;
    this.group.position.set(
      target.x + this.swayX * (1 - ads),
      target.y + this.swayY * (1 - ads) - reloadDip + this.kick * 0.018,
      target.z + this.kick * 0.07);
    this.group.rotation.set(
      this.kick * 0.2 + reloadDip * 1.1,
      (1 - ads) * 0.055 + this.swayX * 0.7,
      (1 - ads) * 0.02 + this.swayX * 1.2 + reloadDip * 0.5);

    if (this.flashMat.opacity > 0) {
      this.flashMat.opacity = Math.max(0, this.flashMat.opacity - dt * 14);
      this.flash.rotation.z += dt * 14;
    }
    if (player.muzzleFlash > 0 && this.flashMat.opacity <= 0.02) {
      this.flashMat.opacity = 0.95;
      this.flash.scale.setScalar(0.85 + Math.random() * 0.5);
      this.flash.rotation.z = Math.random() * 6.28;
    }
  }

  fire(player, actors, level, now) {
    if (this.reloading > 0 || this.cool > 0) return false;
    if (this.ammo <= 0) { this.startReload(); return false; }
    this.ammo--;
    this.cool = 1 / this.S.fireRate;
    this.kickVel += this.S.kick;
    player.recoilVel += 2.4 * (this.S.kick / 0.6);   // shotgun kicks harder and settles slower
    player.shake = Math.max(player.shake, 0.12);
    player.muzzleFlash = 1;

    const eye = player.eyePos();
    const spread = THREE.MathUtils.lerp(this.S.spreadHip, this.S.spreadAds, player.adsAmt);
    const pellets = this.S.pellets || 1;
    let hitOut = null;
    for (let pi = 0; pi < pellets; pi++) {
    const dir = player.forward(new THREE.Vector3());
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();

    let bestDist = this.S.range;
    let bestHit = null;
    for (const a of actors) {
      if (!a.alive || a === player) continue;
      const chest = a.chestPos();
      const head = new THREE.Vector3(a.pos.x, a.pos.y + a.eye + 0.04, a.pos.z);
      for (const [c, r, headshot] of [[head, 0.3, true], [chest, 0.52, false], [new THREE.Vector3(a.pos.x, a.pos.y + 0.5, a.pos.z), 0.45, false]]) {
        const oc = c.clone().sub(eye);
        const tca = oc.dot(dir);
        if (tca < 0) continue;
        const d2 = oc.lengthSq() - tca * tca;
        if (d2 > r * r) continue;
        const t = tca - Math.sqrt(r * r - d2);
        if (t > 0 && t < bestDist) { bestDist = t; bestHit = { actor: a, headshot, point: eye.clone().addScaledVector(dir, t) }; }
      }
    }
    const wall = level.raycast(eye, dir, this.S.range);
    if (wall && wall.dist < bestDist) { bestHit = { wall: true, point: wall.point, normal: wall.normal }; bestDist = wall.dist; }

    const muzzleWorld = this.muzzle.getWorldPosition(new THREE.Vector3());
    const endPoint = eye.clone().addScaledVector(dir, bestDist);
    this.fx.tracer(muzzleWorld, endPoint);

    if (bestHit) {
      if (bestHit.wall) {
        this.fx.impact(bestHit.point, bestHit.normal);
      } else {
        // falloff: full inside `near`, down to `floor` past `far`
        const t = THREE.MathUtils.clamp((bestDist - this.S.near) / Math.max(1, this.S.far - this.S.near), 0, 1);
        const fall = 1 - (1 - this.S.floor) * t;
        const dmg = (bestHit.headshot ? this.S.headDamage : this.S.damage) * fall;
        const killed = bestHit.actor.damage(dmg, player.team, now, player);
        this.fx.blood(bestHit.point);
        hitOut = { hit: true, killed, actor: bestHit.actor, headshot: bestHit.headshot, point: bestHit.point };
      }
    }
    }
    return hitOut || { hit: false };
  }
}
