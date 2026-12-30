// The bodies: his winged soldier, one static shell with no rig. Every bit of
// motion lives in the transform: bank, pitch, hover bob, landing dip, recoil.
import * as THREE from '../vendor/three.module.min.js';
import { getBodyGeo } from './body.js';
import { buildSkeleton, Poser, JOINTS } from './rig.js';

// plume: a cone with its mouth at the origin, fading to nothing along its length
function plumeGeometry(len, rad) {
  const g = new THREE.ConeGeometry(rad, len, 10, 1, true);
  g.translate(0, -len / 2, 0);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, -pos.getY(i) / len));
    const v = Math.pow(1 - t, 1.6);
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export const TEAMS = {
  us: { main: 0x1e8fa0, mainDark: 0x145f6b, gold: 0xd8a53c, visor: 0x4fe8ff, jet: 0x7ff2ff, cloth: 0x2a4c52 },
  them: { main: 0x8e2f24, mainDark: 0x5c1d16, gold: 0xc98f30, visor: 0xff9a4a, jet: 0xffa855, cloth: 0x4a2420 },
};

export class Character {
  constructor(team) {
    const c = TEAMS[team] || TEAMS.us;
    this.team = team;
    this.pal = c;

    this.root = new THREE.Group();      // at the feet
    this.body = new THREE.Group();      // banks, pitches, kicks
    // the mesh is modelled facing +z, the game faces -z at yaw 0
    this.flip = new THREE.Group();
    this.flip.rotation.y = Math.PI;
    this.root.add(this.flip);
    this.flip.add(this.body);

    // pitch and bank pivot at the hips, not at the boots
    this.pose = new THREE.Group();
    this.pose.position.y = 0.95;
    this.body.add(this.pose);

    const geo = getBodyGeo(team);
    this.mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.62, metalness: 0.18,
      emissive: 0x02070a, emissiveIntensity: 0.12,
    });
    this.bones = buildSkeleton();
    const boneList = Object.keys(JOINTS).map(n => this.bones[n]);
    this.poser = new Poser(this.bones);
    if (geo) {
      this.mesh = new THREE.SkinnedMesh(geo, this.mat);
      this.mesh.add(this.bones.root);
      this.mesh.position.y = -0.95;
      this.mesh.frustumCulled = false;
      this.mesh.castShadow = true;
      this.mesh.updateMatrixWorld(true);
      this.mesh.bind(new THREE.Skeleton(boneList));
      this.pose.add(this.mesh);
    } else {
      // the game still runs if the mesh never arrives
      this.mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.1, 4, 8),
        new THREE.MeshStandardMaterial({ color: c.main, roughness: 0.6, metalness: 0.2 }));
      this.mesh.position.y = 0.95;
      this.pose.add(this.mesh);
    }

    this.hitT = 0;
    this.forceRun = false;   // locomotion: low hover-glide unless this is on

    // jets: one thruster per side, hung off the wing root bone so the plume
    // inherits the wing's sweep instead of sitting on the hip
    this.flames = [];
    this.nozzles = [];
    this.thrusters = [];
    const jetMat = new THREE.MeshBasicMaterial({ color: c.jet, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x39434b, roughness: 0.5, metalness: 0.55 });
    this.jetMat = jetMat;
    for (const s of [-1, 1]) {
      const boneName = s < 0 ? 'wingRootL' : 'wingRootR';
      const j = JOINTS[boneName];
      // an invisible anchor on the wing root bone: it carries the emitter point
      // through the wing's sweep, but not the plume's direction
      const anchor = new THREE.Group();
      anchor.position.set(s * 0.26 - j[0], 1.30 - j[1], -0.36 - j[2]);
      this.bones[boneName].add(anchor);
      this.thrusters.push(anchor);

      // nozzle and plume live in body space so the plume always trails
      // down and back, whatever the wing bone is doing
      const n = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.05, 0.1, 8), nozzleMat);
      n.position.set(s * 0.26, 1.30, -0.36);
      this.root.add(n);
      this.nozzles.push(n);

      const plume = new THREE.Group();
      plume.position.set(s * 0.26, 1.30, -0.36);
      plume.add(new THREE.Mesh(plumeGeometry(0.7, 0.095), jetMat));
      plume.visible = false;
      this.root.add(plume);
      this.flames.push(plume);
    }

    // visor glow over the face
    this.visor = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.055),
      new THREE.MeshBasicMaterial({ color: c.visor, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.visor.position.set(0, 1.62 - JOINTS.head[1], 0.19 - JOINTS.head[2]);
    this.bones.head.add(this.visor);

    this.t = Math.random() * 6.28;
    this.lean = 0;
    this.dip = 0;
    this.kick = 0;
    this.jetAmt = 0;
    this.ground = 1;
    this.turn = 0;
    this.lastYaw = null;
  }

  // state: { speed, onGround, jetting, sliding, aimPitch }
  animate(dt, st) {
    this.t += dt;
    const spd = st.speed || 0;
    const runK = Math.min(1, spd / 7);
    this.jetAmt += ((st.jetting ? 1 : 0) - this.jetAmt) * Math.min(1, dt * 8);
    this.dip = Math.max(0, this.dip - dt * 3.2);
    this.kick = Math.max(0, this.kick - dt * 6.5);
    this.ground += ((st.onGround && !st.jetting ? 1 : 0) - this.ground) * Math.min(1, dt * 5);

    // how hard he is turning, from the yaw the owner writes on root
    const yaw = this.root.rotation.y;
    let dy = this.lastYaw === null ? 0 : yaw - this.lastYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.lastYaw = yaw;
    const rate = dy / Math.max(dt, 1e-3);
    this.turn += (rate - this.turn) * Math.min(1, dt * 7);

    // standing he pitches back so the trailing legs come under him
    this.lean += ((spd / 9) * 0.2 + (st.sliding ? 0.12 : 0) - this.lean) * Math.min(1, dt * 6);

    const hover = 1 - this.ground;
    this.pose.rotation.x = -0.34 * this.ground + this.lean + this.jetAmt * 0.22 - this.kick * 0.11;
    this.pose.rotation.z = THREE.MathUtils.clamp(-this.turn * 0.055, -0.55, 0.55) + (st.sliding ? 0.1 : 0);
    this.pose.position.y = 0.95 - this.dip + Math.sin(this.t * 1.7) * 0.035 * (0.35 + hover * 0.65);
    this.body.position.y = Math.sin(this.t * 0.9) * 0.012;
    this.body.position.z = this.kick * 0.06;

    // jets
    const on = this.jetAmt > 0.06;
    this.jetMat.opacity = 0.45 + this.jetAmt * 0.5;
    if (!this._wp) { this._wp = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._qd = new THREE.Quaternion(); this._d = new THREE.Vector3(); this._neg = new THREE.Vector3(0, -1, 0); }
    this.root.getWorldQuaternion(this._q);
    // world direction: down and back in player space, never derived from a bone
    this._d.set(0, -1, -0.45).normalize().applyQuaternion(this._q);
    this._qd.setFromUnitVectors(this._neg, this._d);
    for (let i = 0; i < this.flames.length; i++) {
      const w = this.thrusters[i].getWorldPosition(this._wp);
      const local = this.root.worldToLocal(w.clone());
      this.flames[i].position.copy(local);
      this.nozzles[i].position.copy(local);
      this.flames[i].quaternion.copy(this._q).invert().multiply(this._qd);
    }
    for (const f of this.flames) {
      f.visible = on;
      if (on) {
        const k = this.jetAmt * (0.75 + Math.random() * 0.45);
        f.scale.set(0.85 + Math.random() * 0.25, k * 1.25, 0.85 + Math.random() * 0.25);
      }
    }
    this.visor.material.opacity = 0.55 + Math.sin(this.t * 2.3) * 0.12 + this.jetAmt * 0.2;

    // skeleton: the clips own every bone, the transform above only moves the body
    this.hitT = Math.max(0, this.hitT - dt * 2.6);
    this.poser.update(dt, {
      speed: spd, onGround: st.onGround, jetting: st.jetting,
      aim: st.aim || 0, hit: Math.min(1, this.hitT * 1.6), phase: this.t * (2.2 + spd * 1.55),
      t: this.t, forceRun: this.forceRun,
    });
  }

  dispose() {
    this.root.traverse(o => { if (o.isMesh) { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); } });
  }
}
