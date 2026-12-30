// Bots: they run the node, shoot at what they see, and hop on jets to get up buildings.
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG, PALETTE } from './config.js';
import { Actor } from './actor.js';

function makeBody(team) {
  const g = new THREE.Group();
  const col = team === 'us' ? PALETTE.us : PALETTE.them;
  const suit = new THREE.MeshStandardMaterial({ color: team === 'us' ? 0x3f6f7c : 0x7a4038, roughness: 0.72, metalness: 0.08 });
  const glow = new THREE.MeshBasicMaterial({ color: col, toneMapped: false });
  const dark = new THREE.MeshStandardMaterial({ color: 0x33383f, roughness: 0.85, metalness: 0.05 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.32), suit);
  torso.position.y = 1.18; g.add(torso);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), glow);
  chest.position.set(0, 1.26, 0.17); g.add(chest);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), dark);
  head.position.y = 1.6; g.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.06), glow);
  visor.position.set(0, 1.6, 0.14); g.add(visor);

  const legMat = suit;
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.2), legMat);
    leg.geometry.translate(0, -0.36, 0);
    leg.position.set(s * 0.14, 0.86, 0);
    g.add(leg); legs.push(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.28), dark);
    boot.position.set(s * 0.14, 0.07, 0.03);
    g.add(boot);
  }
  const arms = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.55, 0.15), suit);
    arm.geometry.translate(0, -0.27, 0);
    arm.position.set(s * 0.33, 1.42, 0);
    arm.rotation.x = s < 0 ? -1.1 : -0.9;
    g.add(arm); arms.push(arm);
  }
  // jet pack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.16), dark);
  pack.position.set(0, 1.2, -0.22); g.add(pack);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.12, 8), glow);
  nozzle.position.set(0, 0.97, -0.24); g.add(nozzle);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.6, 8),
    new THREE.MeshBasicMaterial({ color: 0xffc07a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  flame.position.set(0, 0.62, -0.24);
  flame.rotation.x = Math.PI;
  flame.visible = false;
  g.add(flame);
  // rifle
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, 0.6), dark);
  gun.position.set(0.3, 1.22, 0.32); g.add(gun);
  const gunTip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.03), glow);
  gunTip.position.set(0.3, 1.22, 0.63); g.add(gunTip);

  // team marker: a small diamond that reads from any angle
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
  marker.position.y = 2.08;
  g.add(marker);

  g.traverse(o => { if (o.isMesh && o.material && o.material.isMeshStandardMaterial) { o.castShadow = true; } });
  return { group: g, legs, arms, flame, marker, gun, head };
}

const NAMES_US = ['RAWA', 'NOX', 'SAMIR'];
const NAMES_THEM = ['VULTURE', 'ASH', 'KITE'];

export class Bot extends Actor {
  constructor(scene, team, index, skill = 0.5) {
    super(team, team === 'us' ? NAMES_US[index] : NAMES_THEM[index]);
    this.skill = skill;
    this.scene = scene;
    const parts = makeBody(team);
    this.parts = parts;
    this.mesh = parts.group;
    scene.add(this.mesh);
    this.yaw = 0;
    this.fireCool = 0;
    this.burst = 0;
    this.aimError = new THREE.Vector3();
    this.aimTarget = new THREE.Vector3();
    this.thinkT = Math.random() * 0.4;
    this.strafeDir = Math.random() > 0.5 ? 1 : -1;
    this.strafeT = 1 + Math.random();
    this.target = null;
    this.jetT = 0;
    this.jetFuel = 100;
    this.wander = new THREE.Vector3((Math.random() - 0.5) * 20, 0, (Math.random() - 0.5) * 20);
    this.animT = Math.random() * 10;
    this.legPhase = 0;
  }

  pickTarget(actors, level) {
    let best = null, bestScore = 1e9;
    const eye = this.eyePos();
    for (const a of actors) {
      if (!a.alive || a.team === this.team) continue;
      const d = a.chestPos().distanceTo(eye);
      if (d > 52) continue;
      const dir = a.chestPos().sub(eye).normalize();
      const hit = level.raycast(eye, dir, d - 0.6);
      const visible = !hit;
      const score = d * (visible ? 1 : 2.6) - (a === this.lastAttacker ? 12 : 0);
      if (score < bestScore) { bestScore = score; best = a; }
    }
    return best;
  }

  think(dt, actors, level, match) {
    this.target = this.pickTarget(actors, level);
    const nodePos = match.nodeCenter;
    const mine = match.owner === this.team;
    const contested = match.contested;
    let goal;
    if (this.target && this.target.chestPos().distanceTo(this.chestPos()) < 34) {
      goal = this.target.chestPos();
    } else if (!mine || contested) {
      goal = nodePos;
    } else {
      // defend: orbit the node
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = 2 + Math.random() * 2; this.wander.set((Math.random() - 0.5) * 12, 0, (Math.random() - 0.5) * 12); }
      goal = nodePos.clone().add(this.wander);
    }
    this.goal = goal;
  }

  update(dt, level, actors, now, fx, match) {
    if (!this.alive) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = 0.25 + Math.random() * 0.25; this.think(dt, actors, level, match); }

    const eye = this.eyePos();
    const goal = this.goal || match.nodeCenter;
    const toGoal = goal.clone().sub(this.pos); toGoal.y = 0;
    const distGoal = toGoal.length();
    const wish = distGoal > 0.5 ? toGoal.normalize() : new THREE.Vector3();

    // obstacle feelers
    const ahead = wish.clone().multiplyScalar(2.2);
    const probe = this.pos.clone().add(ahead); probe.y += 1.0;
    const blocked = !this.freeAt(level.colliders, probe);
    if (blocked) {
      wish.applyAxisAngle(new THREE.Vector3(0, 1, 0), (this.strafeDir) * 1.1);
      if (this.onGround && this.jetFuel > 40) { this.vel.y = Math.max(this.vel.y, 7); this.jetFuel -= 18; }
    }

    // combat: face target, strafe, shoot
    if (this.target && this.target.alive) {
      const tgt = this.target.chestPos();
      const dirTo = tgt.clone().sub(eye);
      const dist = dirTo.length();
      this.yaw = Math.atan2(-dirTo.x, -dirTo.z);
      const wantPitch = Math.asin(THREE.MathUtils.clamp(dirTo.y / dist, -1, 1));
      this.pitch = THREE.MathUtils.lerp(this.pitch || 0, wantPitch, Math.min(1, dt * 6));

      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = 0.8 + Math.random() * 1.4; this.strafeDir *= -1; }
      const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(this.strafeDir * 0.85);
      wish.multiplyScalar(0.45).add(side).normalize();

      // fire in bursts with error based on skill
      this.fireCool -= dt;
      this.seenT = (this.seenT || 0) + dt;
      if (dist < 40 && this.fireCool <= 0 && this.seenT > 0.45) {
        const err = (1 - this.skill) * 0.09 + dist * 0.0016;
        const aim = tgt.clone().add(new THREE.Vector3(
          (Math.random() - 0.5) * err * 8, (Math.random() - 0.5) * err * 5, (Math.random() - 0.5) * err * 8));
        const d = aim.sub(eye).normalize();
        const wall = level.raycast(eye, d, dist);
        const end = eye.clone().addScaledVector(d, wall ? wall.dist : dist);
        fx.tracer(eye.clone().add(new THREE.Vector3(0.3, 0.1, 0)), end);
        if (!wall || wall.dist > dist - 0.7) {
          const hit = Math.random() < 0.24 + this.skill * 0.3;
          if (hit) {
            const dmg = 6.5 + this.skill * 3.5;
            this.target.damage(dmg, this.team, now, this);
            this.target.lastAttacker = this;
            fx.blood(end);
          }
        } else if (wall) fx.impact(wall.point, wall.normal);
        this.fireCool = 0.22 + Math.random() * 0.2;
      }
    } else {
      this.seenT = 0;
      this.yaw = THREE.MathUtils.lerp(this.yaw, Math.atan2(-wish.x, -wish.z) || this.yaw, Math.min(1, dt * 5));
    }

    // jets to climb when the goal is above
    this.jetFuel = Math.min(100, this.jetFuel + dt * 26);
    const heightDiff = goal.y - this.pos.y;
    let jetting = false;
    if ((heightDiff > 2.5 || (blocked && !this.onGround)) && this.jetFuel > 12) {
      jetting = true;
      this.vel.y += CONFIG.jetThrust * 0.8 * dt;
      this.jetFuel -= dt * 34;
      if (fx && Math.random() < 0.25) fx.jetPuff(this.pos, this.vel);
    }

    // locomotion
    const speed = CONFIG.runSpeed * (this.team === 'us' ? 0.94 : 0.9);
    if (this.onGround) {
      const nf = 1 - Math.min(1, 10 * dt);
      this.vel.x *= nf; this.vel.z *= nf;
    }
    const accel = this.onGround ? 46 : 20;
    const cur = this.vel.x * wish.x + this.vel.z * wish.z;
    const add = Math.min(accel * dt, Math.max(0, speed - cur));
    if (wish.lengthSq() > 0.001) { this.vel.x += wish.x * add; this.vel.z += wish.z * add; }

    // stay off each other and off the player
    for (const a of actors) {
      if (a === this || !a.alive) continue;
      const d = this.pos.clone().sub(a.pos); d.y = 0;
      const l = d.length();
      if (l > 0.01 && l < 1.5) this.vel.addScaledVector(d.normalize(), (1.5 - l) * 12 * dt * 3);
    }

    this.step(dt, level.colliders, jetting ? 0.75 : 1);
    this.regen(dt, now);
    this.animate(dt, jetting);
  }

  animate(dt, jetting) {
    const p = this.parts;
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.yaw;
    const speed = Math.hypot(this.vel.x, this.vel.z);
    this.legPhase += dt * speed * 1.9;
    if (this.onGround) {
      p.legs[0].rotation.x = Math.sin(this.legPhase) * 0.7 * Math.min(1, speed / 6);
      p.legs[1].rotation.x = -Math.sin(this.legPhase) * 0.7 * Math.min(1, speed / 6);
    } else {
      p.legs[0].rotation.x = THREE.MathUtils.lerp(p.legs[0].rotation.x, 0.35, dt * 4);
      p.legs[1].rotation.x = THREE.MathUtils.lerp(p.legs[1].rotation.x, -0.25, dt * 4);
    }
    p.flame.visible = jetting;
    if (jetting) {
      p.flame.scale.set(1, 0.8 + Math.random() * 0.6, 1);
      p.flame.material.opacity = 0.7 + Math.random() * 0.3;
    }
    this.mesh.position.y += Math.sin(this.animT += dt * 2) * 0.005;
  }
}
