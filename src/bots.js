// Bots: they run the node, shoot at what they see, and hop on jets to get up buildings.
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG, PALETTE } from './config.js';
import { Actor } from './actor.js';
import { Character } from './character.js';

const NAMES_US = ['RAWA', 'NOX', 'SAMIR'];
const NAMES_THEM = ['VULTURE', 'ASH', 'KITE'];

export class Bot extends Actor {
  constructor(scene, team, index, skill = 0.5) {
    super(team, team === 'us' ? NAMES_US[index] : NAMES_THEM[index]);
    this.skill = skill;
    this.scene = scene;
    const parts = new Character(team);
    this.parts = parts;
    this.mesh = parts.root;
    scene.add(this.mesh);
    this.yaw = 0;
    this.fireCool = 0;
    this.burst = 0;
    this.aimError = new THREE.Vector3();
    this.aimAmt = 0;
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

    const wantAim = (this.target && this.target.alive) ? 1 : 0;
    this.aimAmt += (wantAim - this.aimAmt) * Math.min(1, dt * 5);

    this.step(dt, level.colliders, jetting ? 0.75 : 1);
    this.regen(dt, now);
    this.animate(dt, jetting);
  }

  animate(dt, jetting) {
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.yaw;
    this.parts.animate(dt, {
      speed: Math.hypot(this.vel.x, this.vel.z),
      onGround: this.onGround,
      jetting: jetting,
      sliding: false,
      aimPitch: this.pitch || 0,
      aim: this.aimAmt,
    });
  }
}
