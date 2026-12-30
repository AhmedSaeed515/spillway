// The body you control: jets, mag-line, brake, slide, kick, spillway burst.
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG, PALETTE } from './config.js';
import { Actor } from './actor.js';
import { Character } from './character.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export class Player extends Actor {
  constructor(scene, camera) {
    super('us', 'YOU');
    this.scene = scene;
    this.camera = camera;
    this.yaw = 0; this.pitch = 0;
    this.input = { moveX: 0, moveZ: 0, lookX: 0, lookY: 0, fire: false, ads: false, jets: false, brake: false, slide: false, kick: false, burst: false, reload: false, line: false };
    this.fuel = CONFIG.jetFuel;
    this.fuelDelay = 0;
    this.slideT = 0; this.slideDir = new THREE.Vector3();
    this.brakeT = 0; this.brakeDashArmed = false; this.jetWasOn = false;
    this.cd = { brake: 0, slide: 0, kick: 0, burst: 0, line: 0 };
    this.line = null;
    this.lineMesh = null;
    this.recoil = 0; this.recoilVel = 0;
    this.fireZoom = 0;
    this.bob = 0; this.landDip = 0; this.shake = 0;
    this.adsAmt = 0;
    this.trailTimer = 0;
    this.muzzleFlash = 0;
    this.hitFlash = 0;
    this.spawn = new THREE.Vector3(0, 0, 22);
    this.deadCamT = 0;
    this.thirdPerson = true;
    this.character = new Character('us');
    this.scene.add(this.character.root);
    this.camPos = null;
    this.buildLineMesh();
  }

  buildLineMesh() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const mat = new THREE.LineBasicMaterial({ color: PALETTE.us, transparent: true, opacity: 0.95, toneMapped: false });
    this.lineMesh = new THREE.Line(geo, mat);
    this.lineMesh.frustumCulled = false;
    this.lineMesh.visible = false;
    this.scene.add(this.lineMesh);
  }

  look(dx, dy, sens) {
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
    const lim = Math.PI / 2 - 0.02;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
  }

  forward(out = _v) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  }
  flatForward(out = _v) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  flatRight(out = _v2) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  respawn() {
    this.pos.copy(this.spawn);
    this.vel.set(0, 0, 0);
    this.health = CONFIG.maxHealth;
    this.alive = true;
    this.fuel = CONFIG.jetFuel;
    this.line = null; this.lineMesh.visible = false;
    this.slideT = 0; this.crouch = 0;
  }

  tryLine(level, enemies, now) {
    if (this.cd.line > 0) return;
    if (this.line) { this.releaseLine(); this.cd.line = 0.25; return; }
    const eye = this.eyePos();
    const dir = this.forward(new THREE.Vector3());
    // enemies first
    let best = null;
    for (const e of enemies) {
      if (!e.alive) continue;
      const c = e.chestPos();
      const to = c.clone().sub(eye);
      const proj = to.dot(dir);
      if (proj < 1.5 || proj > CONFIG.lineRange) continue;
      const perp = to.clone().addScaledVector(dir, -proj).length();
      if (perp < 1.5 && (!best || proj < best.dist)) best = { dist: proj, point: c, enemy: e };
    }
    const hit = level.raycast(eye, dir, CONFIG.lineRange);
    if (hit && (!best || hit.dist < best.dist)) best = { dist: hit.dist, point: hit.point, normal: hit.normal, enemy: null };
    if (!best) { this.cd.line = 0.3; return; }
    this.line = {
      anchor: best.point.clone(), len: Math.max(4, best.point.distanceTo(eye)), t: 0,
      enemy: best.enemy || null, normal: best.normal ? best.normal.clone() : new THREE.Vector3(0, 1, 0),
    };
    this.lineMesh.visible = true;
    this.cd.line = CONFIG.lineCooldown;
  }

  releaseLine() {
    this.line = null;
    this.lineMesh.visible = false;
  }

  doKick(actors, now) {
    if (this.cd.kick > 0) return null;
    this.cd.kick = CONFIG.kickCooldown;
    const f = this.flatForward(new THREE.Vector3());
    let hitAny = null;
    for (const a of actors) {
      if (!a.alive || a === this || a.team === this.team) continue;
      const to = a.pos.clone().sub(this.pos); to.y = 0;
      const d = to.length();
      if (d > CONFIG.kickRange || d < 0.01) continue;
      to.normalize();
      if (to.dot(f) < 0.45) continue;
      a.damage(CONFIG.kickDamage, this.team, now, this);
      a.vel.addScaledVector(to, CONFIG.kickKnock).y += 6.5;
      a.lastHurt = now;
      hitAny = a;
    }
    return hitAny;
  }

  doBurst(actors, now, fx) {
    if (this.cd.burst > 0) return;
    this.cd.burst = CONFIG.burstCooldown;
    const c = this.chestPos();
    for (const a of actors) {
      if (!a.alive || a === this) continue;
      const d = a.chestPos().distanceTo(c);
      if (d > CONFIG.burstRadius) continue;
      const dir = a.chestPos().sub(c).normalize();
      const fall = 1 - d / CONFIG.burstRadius;
      a.damage(CONFIG.burstDamage * (0.5 + fall * 0.5), this.team, now, this);
      a.vel.addScaledVector(dir, CONFIG.burstKnock * (0.5 + fall)).y += 5 * fall;
    }
    this.vel.y = Math.max(this.vel.y, 9.5);
    this.shake = Math.max(this.shake, 0.5);
    if (fx) fx.burst(c, this.team);
  }

  update(dt, level, actors, now, fx) {
    const inp = this.input;
    if (this.cd.brake > 0) this.cd.brake -= dt;
    if (this.cd.slide > 0) this.cd.slide -= dt;
    if (this.cd.kick > 0) this.cd.kick -= dt;
    if (this.cd.burst > 0) this.cd.burst -= dt;
    if (this.cd.line > 0) this.cd.line -= dt;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 9);

    if (!this.alive) {
      this.deadCamT += dt;
      return;
    }

    // ---- aim / move basis
    const fwd = this.flatForward(new THREE.Vector3());
    const right = this.flatRight(new THREE.Vector3());
    const wish = new THREE.Vector3()
      .addScaledVector(fwd, inp.moveZ)
      .addScaledVector(right, inp.moveX);
    if (wish.lengthSq() > 1) wish.normalize();

    // ---- vector brake: stop dead, then dash off in any direction
    if (inp.brake && this.cd.brake <= 0 && this.brakeT <= 0) {
      this.cd.brake = CONFIG.brakeCooldown;
      this.brakeT = CONFIG.brakeWindow;
      this.brakeDashArmed = true;
      this.vel.multiplyScalar(0.02);
      this.shake = Math.max(this.shake, 0.35);
      if (fx) fx.brakePuff(this.chestPos());
    }
    if (this.brakeT > 0) {
      this.brakeT -= dt;
      // hold position while braking, then dash
      if (this.brakeDashArmed && wish.lengthSq() > 0.05) {
        this.brakeDashArmed = false;
        this.vel.addScaledVector(wish, CONFIG.brakeDashSpeed);
        this.vel.y += 2.2;
        this.brakeT = 0;
        this.shake = Math.max(this.shake, 0.28);
      } else {
        this.vel.multiplyScalar(1 - Math.min(1, dt * 26));
      }
    }

    // ---- slide
    if (inp.slide && this.onGround && this.cd.slide <= 0 && this.slideT <= 0) {
      this.cd.slide = CONFIG.slideCooldown;
      this.slideT = CONFIG.slideTime;
      const dir = wish.lengthSq() > 0.05 ? wish.clone() : fwd.clone();
      this.slideDir.copy(dir).normalize();
      const spd = Math.max(this.vel.length(), CONFIG.runSpeed);
      this.vel.copy(this.slideDir).multiplyScalar(spd * CONFIG.slideBoost);
    }
    if (this.slideT > 0) {
      this.slideT -= dt;
      this.crouch = Math.min(1, this.crouch + dt * 9);
    } else {
      this.crouch = Math.max(0, this.crouch - dt * 7);
    }

    // ---- wing jets
    let jetting = false;
    if (inp.jets && this.fuel > 0.5 && this.brakeT <= 0) {
      jetting = true;
      // a short punch on ignition, then a climb that saturates fast
      if (!this.jetWasOn) this.vel.y = Math.max(this.vel.y, CONFIG.jetPop);
      const rise = Math.max(0, this.vel.y);
      const falloff = 1 - Math.min(1, rise / CONFIG.jetMaxRise) * 0.75;
      this.vel.y += CONFIG.jetThrust * falloff * dt;
      this.fuel = Math.max(0, this.fuel - CONFIG.jetDrain * dt);
      this.fuelDelay = CONFIG.jetRegenDelay;
      // small forward assist so flight feels directed, plus damping of run speed in air
      this.vel.addScaledVector(wish, 9 * dt);
      if (fx && Math.random() < 0.6) fx.jetPuff(this.pos, this.vel);
      this.jetWasOn = true;
    } else {
      this.jetWasOn = false;
      this.fuelDelay = Math.max(0, this.fuelDelay - dt);
      if (this.fuelDelay <= 0) this.fuel = Math.min(CONFIG.jetFuel, this.fuel + CONFIG.jetRegen * dt);
    }

    // ---- acceleration
    if (this.onGround && this.slideT <= 0) {
      // friction as constant deceleration (m/s^2), not a per-frame percentage:
      // a percentage made the run cap out at half speed and made the stop feel like ice
      const hv = Math.hypot(this.vel.x, this.vel.z);
      if (hv > 0.001) {
        const ns = Math.max(0, hv - CONFIG.groundFriction * dt);
        const f = ns / hv;
        this.vel.x *= f; this.vel.z *= f;
      }
      this.accelerate(wish, CONFIG.runSpeed, CONFIG.groundAccel, dt);
    } else if (this.slideT > 0) {
      // low friction slide, slight steer
      this.vel.x *= 1 - 1.1 * dt; this.vel.z *= 1 - 1.1 * dt;
      this.vel.addScaledVector(wish, 4 * dt);
    } else if (!jetting) {
      this.accelerate(wish, CONFIG.airSpeedCap, CONFIG.airAccel, dt);
    }

    // ---- mag-line physics
    if (this.line) {
      const L = this.line;
      L.t += dt;
      if (L.enemy) {
        if (!L.enemy.alive) { this.releaseLine(); }
        else {
          L.anchor.copy(L.enemy.chestPos());
          const to = L.anchor.clone().sub(this.chestPos());
          const d = to.length();
          if (d < 2.2) { this.releaseLine(); }
          else {
            to.normalize();
            this.vel.addScaledVector(to, CONFIG.lineReel * 1.15 * dt * 3.4);
            this.vel.multiplyScalar(1 - 0.6 * dt);
            if (d < 5.5) { L.enemy.vel.addScaledVector(to.clone().negate(), 6); L.enemy.lastHurt = now; }
          }
        }
      } else {
        const to = L.anchor.clone().sub(this.chestPos());
        const d = to.length();
        if (d < 3.2) { this.releaseLine(); }
        else {
          to.normalize();
          // reel toward the anchor: this is what makes it feel like a line, not a rope
          this.vel.addScaledVector(to, CONFIG.lineReel * dt * 1.9);
          if (wish.lengthSq() > 0.05) this.vel.addScaledVector(wish, 6 * dt);
          // rope constraint keeps the swing
          const chest = this.chestPos();
          const delta = chest.clone().sub(L.anchor);
          const dist = delta.length();
          if (dist > L.len) {
            delta.normalize();
            const correction = dist - L.len;
            this.pos.addScaledVector(delta, -correction);
            const radial = this.vel.dot(delta);
            if (radial > 0) this.vel.addScaledVector(delta, -radial);
          }
        }
      }
      if (L.t > CONFIG.lineMaxTime) this.releaseLine();
      if (this.onGround && L.t > 0.35 && !L.enemy) this.releaseLine();
      // draw the line
      if (this.line) {
        const p = this.lineMesh.geometry.attributes.position;
        const hand = this.camera.localToWorld(new THREE.Vector3(0.32, -0.28, -0.5));
        p.setXYZ(0, hand.x, hand.y, hand.z);
        p.setXYZ(1, this.line.anchor.x, this.line.anchor.y, this.line.anchor.z);
        p.needsUpdate = true;
      }
    }

    // ---- drag and speed caps: momentum has to die
    if (!this.onGround && !jetting && this.brakeT <= 0) {
      const k = Math.max(0, 1 - CONFIG.airDrag * dt);
      this.vel.x *= k; this.vel.z *= k;
    }
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > CONFIG.maxHorizontal) {
      const f = CONFIG.maxHorizontal / hs;
      this.vel.x *= f; this.vel.z *= f;
    }
    if (this.vel.y > CONFIG.maxVertical) this.vel.y = CONFIG.maxVertical;

    // ---- integrate
    const wasAir = !this.onGround;
    this.step(dt, level.colliders, jetting ? 0.72 : 1);
    if (wasAir && this.onGround) {
      this.landDip = Math.min(0.16, Math.abs(this.vel.y) * 0.012 + 0.05);
      this.shake = Math.max(this.shake, Math.min(0.5, Math.abs(this.vel.y) * 0.03));
    }
    this.landDip = Math.max(0, this.landDip - dt * 1.6);
    this.regen(dt, now);

    // ---- camera
    const speed = Math.hypot(this.vel.x, this.vel.z);
    this.bob += dt * (this.onGround ? speed * 1.5 : 1.2);
    const bobY = this.onGround ? Math.sin(this.bob) * Math.min(0.05, speed * 0.006) : 0;
    const bobX = this.onGround ? Math.cos(this.bob * 0.5) * Math.min(0.035, speed * 0.004) : 0;

    // recoil spring
    this.recoilVel += -this.recoil * 120 * dt;
    this.recoilVel *= 1 - Math.min(1, dt * 14);
    this.recoil += this.recoilVel * dt;

    this.adsAmt += ((inp.ads ? 1 : 0) - this.adsAmt) * Math.min(1, dt * 9);

    const eye = this.eyePos();
    const shakeAmt = this.shake * 0.05;
    const camRight = this.flatRight(new THREE.Vector3());
    const back = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let camTarget;
    if (this.thirdPerson) {
      const dist = 3.5 - this.adsAmt * 1.0;
      camTarget = eye.clone()
        .addScaledVector(back, dist)
        .addScaledVector(camRight, 0.85)
        .add(new THREE.Vector3(0, 0.55 - Math.sin(this.pitch) * 0.45, 0));
      const dir = camTarget.clone().sub(eye);
      const len = dir.length();
      dir.normalize();
      const hit = level.raycast(eye, dir, len);
      if (hit) camTarget.copy(eye).addScaledVector(dir, Math.max(0.7, hit.dist - 0.3));
    } else {
      camTarget = eye.clone();
    }
    if (!this.camPos) this.camPos = camTarget.clone();
    const damp = 1 - Math.pow(0.0009, dt);
    this.camPos.lerp(camTarget, Math.min(1, damp));
    this.camera.position.set(
      this.camPos.x + bobX + (Math.random() - 0.5) * shakeAmt,
      this.camPos.y + bobY - this.landDip + (Math.random() - 0.5) * shakeAmt,
      this.camPos.z);
    const rollTarget = -inp.moveX * 0.016 - (this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw)) * 0.0018;
    this.camera.rotation.set(0, 0, 0);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch + this.recoil * 0.04;
    this.camera.rotation.z = rollTarget;
    // a small pull while the trigger is held, back to normal on release: enough
    // to feel the shot, not a scope
    this.fireZoom += ((inp.fire ? 1 : 0) - this.fireZoom) * Math.min(1, dt * 10);
    this.camera.fov = THREE.MathUtils.lerp(78, 64, this.adsAmt) - this.fireZoom * 6;
    this.camera.updateProjectionMatrix();
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    if (window.__camOverride) {   // debug frames only
      const o = window.__camOverride;
      this.camera.position.set(o.pos[0], o.pos[1], o.pos[2]);
      this.camera.lookAt(o.look[0], o.look[1], o.look[2]);
      this.camera.updateMatrixWorld();
    }

    // ---- body
    const ch = this.character;
    ch.root.position.copy(this.pos);
    ch.root.rotation.y = this.yaw;
    ch.dip = this.landDip * 2.2;
    ch.animate(dt, {
      speed: Math.hypot(this.vel.x, this.vel.z),
      onGround: this.onGround,
      jetting: jetting,
      sliding: this.slideT > 0,
      aimPitch: this.pitch,
      aim: this.adsAmt,
    });
    ch.root.visible = this.thirdPerson && this.alive;
  }

  accelerate(wish, maxSpeed, accel, dt) {
    if (wish.lengthSq() < 1e-4) return;
    const cur = this.vel.x * wish.x + this.vel.z * wish.z;
    const add = Math.min(accel * dt, Math.max(0, maxSpeed - cur));
    this.vel.x += wish.x * add;
    this.vel.z += wish.z * add;
  }
}
