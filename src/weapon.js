// Viewmodel rifle + hitscan. The gun is the only thing in the game that is not the world.
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG } from './config.js';

const _ray = new THREE.Vector3();

export class Weapon {
  constructor(camera, fx) {
    this.camera = camera;
    this.fx = fx;
    this.ammo = CONFIG.magSize;
    this.reserve = Infinity;
    this.reloading = 0;
    this.cool = 0;
    this.kick = 0;
    this.kickVel = 0;
    this.swayX = 0; this.swayY = 0;
    this.buildModel();
  }

  buildModel() {
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x4a5158, roughness: 0.52, metalness: 0.45 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.66, metalness: 0.3 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xff9c4a, emissive: 0xff6a1f, emissiveIntensity: 1.4, roughness: 0.4 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x545b63, roughness: 0.9, metalness: 0.05 });

    const add = (w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    add(0.11, 0.13, 0.62, 0, 0, 0, metal);            // receiver
    add(0.075, 0.075, 0.44, 0, 0.015, -0.48, dark);   // barrel shroud
    add(0.045, 0.045, 0.2, 0, 0.015, -0.72, metal);   // muzzle
    add(0.09, 0.16, 0.2, 0, -0.13, 0.06, dark);       // magazine
    add(0.08, 0.1, 0.22, 0, -0.02, 0.34, metal);      // stock
    add(0.05, 0.05, 0.12, 0, 0.11, -0.1, dark);       // sight riser
    add(0.025, 0.025, 0.03, 0, 0.145, -0.12, accent); // sight dot
    add(0.06, 0.09, 0.16, 0.055, -0.1, 0.16, glove);  // hand
    add(0.05, 0.07, 0.12, -0.05, -0.12, -0.24, glove);// fore hand
    add(0.02, 0.02, 0.26, 0.062, -0.01, 0.02, accent);// side rail light

    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.015, -0.84);
    g.add(this.muzzle);

    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55),
      new THREE.MeshBasicMaterial({ map: null, color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.flash.position.set(0, 0.015, -0.86);
    g.add(this.flash);

    g.scale.setScalar(0.86);
    g.position.set(0.2, -0.2, -0.38);
    g.rotation.set(0.02, 0.06, 0.01);
    this.group = g;
    this.basePos = g.position.clone();
    this.adsPos = new THREE.Vector3(0.0, -0.135, -0.3);
    this.camera.add(g);
    this.glow = null;
  }

  startReload() {
    if (this.reloading > 0 || this.ammo === CONFIG.magSize) return;
    this.reloading = CONFIG.reloadTime;
  }

  update(dt, player) {
    if (this.cool > 0) this.cool -= dt;
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) { this.ammo = CONFIG.magSize; this.reloading = 0; }
    }
    // recoil spring
    this.kickVel += -this.kick * 160 * dt;
    this.kickVel *= 1 - Math.min(1, dt * 16);
    this.kick += this.kickVel * dt;

    const speed = Math.hypot(player.vel.x, player.vel.z);
    this.swayX += (Math.sin(player.bob) * 0.012 * Math.min(1, speed / 8) - this.swayX) * Math.min(1, dt * 8);
    this.swayY += (Math.cos(player.bob * 2) * 0.01 * Math.min(1, speed / 8) - this.swayY) * Math.min(1, dt * 8);

    const ads = player.adsAmt;
    const asp = this.camera.aspect || 1.6;
    const sc = THREE.MathUtils.clamp(0.66 + asp * 0.16, 0.68, 0.92);
    this.group.scale.setScalar(sc);
    const target = this.basePos.clone().lerp(this.adsPos, ads);
    const reloadDip = this.reloading > 0 ? Math.sin((1 - this.reloading / CONFIG.reloadTime) * Math.PI) * 0.16 : 0;
    this.group.position.set(
      target.x + this.swayX * (1 - ads),
      target.y + this.swayY * (1 - ads) - reloadDip + this.kick * 0.02,
      target.z + this.kick * 0.075);
    this.group.rotation.set(
      this.kick * 0.22 + reloadDip * 1.2,
      (1 - ads) * 0.06 + this.swayX * 0.8,
      (1 - ads) * 0.02 + this.swayX * 1.4);

    if (this.flash.material.opacity > 0) {
      this.flash.material.opacity = Math.max(0, this.flash.material.opacity - dt * 12);
      this.flash.rotation.z += dt * 12;
    }
    if (player.muzzleFlash > 0 && this.flash.material.opacity <= 0.01) {
      this.flash.material.opacity = 0.9;
      this.flash.scale.setScalar(0.8 + Math.random() * 0.6);
    }
  }

  fire(player, actors, level, now) {
    if (this.reloading > 0 || this.cool > 0) return false;
    if (this.ammo <= 0) { this.startReload(); return false; }
    this.ammo--;
    this.cool = 1 / CONFIG.fireRate;
    this.kickVel += 0.55;
    player.recoilVel += 2.4;
    player.shake = Math.max(player.shake, 0.12);
    player.muzzleFlash = 1;

    const eye = player.eyePos();
    const dir = player.forward(new THREE.Vector3());
    const spread = THREE.MathUtils.lerp(CONFIG.spreadHip, CONFIG.spreadAds, player.adsAmt);
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();

    let bestDist = CONFIG.range;
    let bestHit = null;
    // actors: head then body spheres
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
        const thc = Math.sqrt(r * r - d2);
        const t = tca - thc;
        if (t > 0 && t < bestDist) { bestDist = t; bestHit = { actor: a, headshot, point: eye.clone().addScaledVector(dir, t) }; }
      }
    }
    const wall = level.raycast(eye, dir, CONFIG.range);
    if (wall && wall.dist < bestDist) { bestHit = { wall: true, point: wall.point, normal: wall.normal }; bestDist = wall.dist; }

    const muzzleWorld = this.muzzle.getWorldPosition(new THREE.Vector3());
    const endPoint = eye.clone().addScaledVector(dir, bestDist);
    this.fx.tracer(muzzleWorld, endPoint);

    if (bestHit) {
      if (bestHit.wall) {
        this.fx.impact(bestHit.point, bestHit.normal);
      } else {
        const dmg = bestHit.headshot ? CONFIG.headDamage : CONFIG.damage;
        const killed = bestHit.actor.damage(dmg, player.team, now, player);
        this.fx.blood(bestHit.point);
        return { hit: true, killed, actor: bestHit.actor, headshot: bestHit.headshot, point: bestHit.point };
      }
    }
    return { hit: false };
  }
}
