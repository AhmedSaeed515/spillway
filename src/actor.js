// Shared body: AABB collision against the level boxes, health, damage, respawn.
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG } from './config.js';

const EPS = 1e-3;

export class Actor {
  constructor(team, name) {
    this.team = team;             // 'us' | 'them'
    this.name = name;
    this.pos = new THREE.Vector3();   // feet
    this.vel = new THREE.Vector3();
    this.radius = 0.42;
    this.height = 1.72;
    this.eye = 1.56;
    this.onGround = false;
    this.health = CONFIG.maxHealth;
    this.alive = true;
    this.lastHurt = -99;
    this.kills = 0;
    this.deaths = 0;
    this.damageDealt = 0;
    this.respawnTimer = 0;
    this.crouch = 0;              // 0..1 slide crouch
  }

  aabb(p = this.pos) {
    return {
      minX: p.x - this.radius, maxX: p.x + this.radius,
      minY: p.y, maxY: p.y + this.height - this.crouch * 0.55,
      minZ: p.z - this.radius, maxZ: p.z + this.radius,
    };
  }

  overlaps(box, p = this.pos) {
    const a = this.aabb(p);
    return a.minX < box.max.x - EPS && a.maxX > box.min.x + EPS &&
           a.minY < box.max.y - EPS && a.maxY > box.min.y + EPS &&
           a.minZ < box.max.z - EPS && a.maxZ > box.min.z + EPS;
  }

  freeAt(colliders, p) {
    for (const b of colliders) if (this.overlaps(b, p)) return false;
    return true;
  }

  // move along one axis, resolving against boxes
  moveAxis(axis, amount, colliders) {
    if (amount === 0) return false;
    this.pos[axis] += amount;
    let hit = false;
    for (const b of colliders) {
      if (!this.overlaps(b)) continue;
      hit = true;
      if (axis === 'y') {
        if (amount > 0) { this.pos.y = b.min.y - (this.height - this.crouch * 0.55) - EPS; }
        else { this.pos.y = b.max.y + EPS; this.onGround = true; }
      } else if (axis === 'x') {
        if (amount > 0) this.pos.x = b.min.x - this.radius - EPS;
        else this.pos.x = b.max.x + this.radius + EPS;
      } else {
        if (amount > 0) this.pos.z = b.min.z - this.radius - EPS;
        else this.pos.z = b.max.z + this.radius + EPS;
      }
      this.vel[axis] = 0;
    }
    return hit;
  }

  // horizontal move with a step-up so curbs and plinths don't stop you
  moveHorizontal(dt, colliders) {
    const dx = this.vel.x * dt, dz = this.vel.z * dt;
    const startY = this.pos.y;
    let blocked = this.moveAxis('x', dx, colliders) | this.moveAxis('z', dz, colliders);
    if (blocked && (this.onGround || this.vel.y < 1)) {
      // try to step up
      const test = this.pos.clone();
      test.y = startY + 0.62;
      if (this.freeAt(colliders, test)) {
        const saveX = this.pos.x, saveZ = this.pos.z;
        this.pos.y = startY + 0.62;
        this.pos.x = saveX; this.pos.z = saveZ;
        this.moveAxis('x', dx, colliders);
        this.moveAxis('z', dz, colliders);
        // settle back down a touch
        this.pos.y = Math.max(this.pos.y - 0.06, startY);
      }
    }
  }

  step(dt, colliders, gravityScale = 1) {
    this.onGround = false;
    // vertical
    this.vel.y -= CONFIG.gravity * gravityScale * dt;
    if (this.vel.y < -55) this.vel.y = -55;
    this.moveAxis('y', this.vel.y * dt, colliders);
    this.moveHorizontal(dt, colliders);
    // ground probe: if we are resting just above a box or the floor
    if (this.pos.y <= 0.001) { this.pos.y = 0; this.onGround = true; if (this.vel.y < 0) this.vel.y = 0; }
    if (!this.onGround && this.vel.y <= 0.2) {
      const p = this.pos.clone(); p.y -= 0.06;
      if (!this.freeAt(colliders, p)) { this.onGround = true; if (this.vel.y < 0) this.vel.y = 0; }
    }
    // keep inside the arena
    const lim = CONFIG.worldSize - 12;
    this.pos.x = Math.max(-lim, Math.min(lim, this.pos.x));
    this.pos.z = Math.max(-lim, Math.min(lim, this.pos.z));
    if (this.pos.y < -12) this.pos.y = 0;
  }

  eyePos() { return new THREE.Vector3(this.pos.x, this.pos.y + this.eye - this.crouch * 0.5, this.pos.z); }
  chestPos() { return new THREE.Vector3(this.pos.x, this.pos.y + 1.15, this.pos.z); }

  damage(amount, fromTeam, now, attacker) {
    if (!this.alive) return false;
    this.health -= amount;
    this.lastHurt = now;
    const ch = this.character || this.parts;
    if (ch) ch.hitT = 1;
    if (attacker) attacker.damageDealt += Math.min(amount, Math.max(0, amount));
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.deaths++;
      this.respawnTimer = CONFIG.respawnSeconds;
      if (attacker) attacker.kills++;
      return true;   // killed
    }
    return false;
  }

  regen(dt, now) {
    if (this.alive && now - this.lastHurt > CONFIG.regenDelay && this.health < CONFIG.maxHealth) {
      this.health = Math.min(CONFIG.maxHealth, this.health + CONFIG.regenRate * dt);
    }
  }
}
