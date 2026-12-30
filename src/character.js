// The bodies: his winged soldier, one static shell with no rig. Every bit of
// motion lives in the transform: bank, pitch, hover bob, landing dip, recoil.
import * as THREE from '../vendor/three.module.min.js';
import { getBodyGeo } from './body.js';
import { buildSkeleton, Poser, JOINTS } from './rig.js';
import { weaponProp } from './glbmesh.js';

// a soft radial flame sprite: bright core falling to nothing at the edge
let FLAME_TEX = null;
function flameTexture() {
  if (FLAME_TEX) return FLAME_TEX;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,.88)');
  g.addColorStop(0.5, 'rgba(255,255,255,.34)');
  g.addColorStop(0.78, 'rgba(255,255,255,.09)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  FLAME_TEX = new THREE.CanvasTexture(c);
  FLAME_TEX.colorSpace = THREE.SRGBColorSpace;
  return FLAME_TEX;
}

export const TEAMS = {
  us: { main: 0x1e8fa0, mainDark: 0x145f6b, gold: 0xd8a53c, visor: 0x4fe8ff, jet: 0x2fe0ff, cloth: 0x2a4c52 },
  them: { main: 0x8e2f24, mainDark: 0x5c1d16, gold: 0xc98f30, visor: 0xff9a4a, jet: 0xff8a2a, cloth: 0x4a2420 },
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
    const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x6a747e, roughness: 0.6, metalness: 0.12, emissive: 0x141a20, emissiveIntensity: 0.4 });
    for (const s of [-1, 1]) {
      const boneName = s < 0 ? 'wingRootL' : 'wingRootR';
      const j = JOINTS[boneName];
      // invisible anchor on the wing root bone: carries the emitter point only
      const anchor = new THREE.Group();
      anchor.position.set(s * 0.24 - j[0], 1.27 - j[1], -0.33 - j[2]);
      this.bones[boneName].add(anchor);
      this.thrusters.push(anchor);

      // a small dark nozzle tucked into the wing root
      const n = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.07, 8), nozzleMat);
      n.position.set(s * 0.24, 1.27, -0.33);
      this.root.add(n);
      this.nozzles.push(n);

      // a bright core plus a short trail of two smaller, fainter sprites
      const sprite = (size, opacity) => {
        const m = new THREE.SpriteMaterial({
          map: flameTexture(), color: c.jet, opacity,
          blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false,
        });
        const sp = new THREE.Sprite(m);
        sp.scale.set(size, size, 1);
        sp.visible = false;
        this.root.add(sp);
        return sp;
      };
      this.flames.push([
        { sp: sprite(0.16, 0.95), size: 0.16, off: 0.0, op: 0.95 },
        { sp: sprite(0.22, 0.5), size: 0.22, off: 0.16, op: 0.5 },
        { sp: sprite(0.16, 0.28), size: 0.16, off: 0.32, op: 0.28 },
      ]);
    }

    // the rifle, socketed on the right hand. Modelled along +x, so it is turned
    // a quarter turn to lie along the character's forward axis, and scaled from
    // its 2-unit length to a real rifle's 0.95 m.
    this.weapon = null;
    this.weaponKind = 'rifle';
    this.weaponProps = {};
    for (const kind of ['rifle', 'shotgun']) {
      const opts = kind === 'rifle'
        ? { scale: 0.475, ry: -Math.PI / 2, pos: [0.0, -0.03, 0.02] }
        : { scale: 0.46, ry: -Math.PI / 2, pos: [0.0, -0.03, 0.06], color: 0x6d757c, roughness: 0.55, metalness: 0.35 };
      weaponProp('assets/' + kind + (/fullmesh/.test(location.search) ? '' : '_lod') + '.glb', opts).then((m) => {
        m.material = m.material.clone();     // own material, so the near-camera fade can touch it
        m.visible = kind === this.weaponKind;
        this.weaponProps[kind] = m;
        if (kind === this.weaponKind) this.weapon = m;
        this.bones.handR.add(m);
      }).catch((e) => { console.warn(kind + ' socket failed', e.message); });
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
  setWeapon(kind) {
    if (!this.weaponProps[kind]) return;
    this.weaponKind = kind;
    for (const k in this.weaponProps) this.weaponProps[k].visible = k === kind;
    this.weapon = this.weaponProps[kind];
  }

  // fade the body out when the camera is pulled in close, so hugging a wall
  // never shows the inside of the mesh
  setNearFade(a) {
    if (a < 0.999) {
      if (!this.mat.transparent) { this.mat.transparent = true; this.mat.needsUpdate = true; }
      this.mat.opacity = a;
    } else if (this.mat.transparent) {
      this.mat.opacity = 1;
      this.mat.transparent = false;
      this.mat.needsUpdate = true;
    }
    for (const k in this.weaponProps) {
      const m = this.weaponProps[k];
      m.visible = (k === this.weaponKind) && a > 0.05;
      if (m.material) { m.material.transparent = a < 0.999; m.material.opacity = a; }
    }
  }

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
    if (!this._wp) { this._wp = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._d = new THREE.Vector3(); }
    this.root.getWorldQuaternion(this._q);
    // exhaust direction in world space: down and back, never from a bone
    this._d.set(0, -1, -0.5).normalize().applyQuaternion(this._q);
    for (let i = 0; i < this.flames.length; i++) {
      const w = this.thrusters[i].getWorldPosition(this._wp);
      this.nozzles[i].position.copy(this.root.worldToLocal(w.clone()));
      for (const p of this.flames[i]) {
        const at = w.clone().addScaledVector(this._d, p.off * this.jetAmt);
        p.sp.position.copy(this.root.worldToLocal(at));
        p.sp.visible = on;
        if (on) {
          const fl = 0.88 + Math.random() * 0.24;
          p.sp.scale.set(p.size * this.jetAmt * fl, p.size * this.jetAmt * fl * 1.25, 1);
          p.sp.material.opacity = p.op * (0.85 + Math.random() * 0.3);
        }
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
