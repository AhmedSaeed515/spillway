// The bodies from the character sheets: teal and gold with a blue visor for you,
// dark red and gold with an orange visor for them. Low poly, rigged for animation.
import * as THREE from '../vendor/three.module.min.js';

export const TEAMS = {
  us: { main: 0x1e8fa0, mainDark: 0x145f6b, gold: 0xd8a53c, visor: 0x4fe8ff, jet: 0x7ff2ff, cloth: 0x2a4c52 },
  them: { main: 0x8e2f24, mainDark: 0x5c1d16, gold: 0xc98f30, visor: 0xff9a4a, jet: 0xffa855, cloth: 0x4a2420 },
};

export class Character {
  constructor(team) {
    const c = TEAMS[team] || TEAMS.us;
    this.team = team;
    this.pal = c;
    const mat = (color, rough = 0.55, metal = 0.35, emissive = 0x000000, ei = 0) =>
      new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: ei });

    this.mats = {
      main: mat(c.main, 0.68, 0.14),
      dark: mat(c.mainDark, 0.72, 0.12),
      gold: mat(c.gold, 0.5, 0.45),
      steel: mat(0x424a52, 0.66, 0.25),
      cloth: mat(c.cloth, 0.9, 0.05),
      visor: new THREE.MeshBasicMaterial({ color: c.visor, toneMapped: false }),
      jet: new THREE.MeshBasicMaterial({ color: c.jet, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    };

    const box = (w, h, d, x, y, z, material, parent) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };

    this.root = new THREE.Group();      // at the feet
    this.body = new THREE.Group();      // bobs and leans
    // the rig is modelled facing +z, the game faces -z at yaw 0, so the body is
    // turned once here: the camera then sits behind him and sees his back
    this.flip = new THREE.Group();
    this.flip.rotation.y = Math.PI;
    this.root.add(this.flip);
    this.flip.add(this.body);

    // pelvis + torso
    box(0.42, 0.22, 0.28, 0, 1.0, 0, this.mats.dark, this.body);
    box(0.54, 0.52, 0.32, 0, 1.34, 0, this.mats.main, this.body);          // chest
    box(0.5, 0.3, 0.1, 0, 1.4, 0.2, this.mats.gold, this.body);            // chest plate
    box(0.16, 0.16, 0.06, 0, 1.4, 0.26, this.mats.visor, this.body);       // core light
    box(0.62, 0.07, 0.36, 0, 1.1, 0, this.mats.gold, this.body);           // belt
    box(0.5, 0.12, 0.3, 0, 1.62, 0, this.mats.dark, this.body);            // collar

    // head
    this.head = new THREE.Group();
    this.head.position.set(0, 1.74, 0);
    this.body.add(this.head);
    box(0.28, 0.28, 0.28, 0, 0.12, 0, this.mats.main, this.head);
    box(0.14, 0.08, 0.14, 0, -0.03, 0, this.mats.dark, this.head);   // neck
    box(0.32, 0.1, 0.06, 0, 0.12, 0.16, this.mats.visor, this.head);       // visor band
    box(0.34, 0.06, 0.3, 0, 0.27, 0, this.mats.gold, this.head);           // crest
    box(0.1, 0.1, 0.1, 0, 0.02, 0.14, this.mats.steel, this.head);         // chin guard

    // pauldrons
    for (const s of [-1, 1]) {
      const p = box(0.24, 0.2, 0.3, s * 0.38, 1.5, 0, this.mats.main, this.body);
      p.rotation.z = s * 0.18;
      box(0.26, 0.05, 0.32, s * 0.38, 1.59, 0, this.mats.gold, this.body);
    }

    // arms: shoulder pivot -> upper -> elbow pivot -> forearm + gauntlet
    this.arms = [];
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.4, 1.46, 0);
      this.body.add(shoulder);
      box(0.16, 0.34, 0.18, 0, -0.17, 0, this.mats.dark, shoulder);
      const elbow = new THREE.Group();
      elbow.position.set(0, -0.34, 0);
      shoulder.add(elbow);
      box(0.15, 0.3, 0.17, 0, -0.15, 0, this.mats.main, elbow);
      box(0.17, 0.14, 0.19, 0, -0.3, 0.01, this.mats.gold, elbow);        // gauntlet
      box(0.13, 0.12, 0.14, 0, -0.42, 0.02, this.mats.steel, elbow);      // hand
      this.arms.push({ shoulder, elbow, side: s });
    }

    // legs: hip pivot -> thigh -> knee -> shin + boot
    this.legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(s * 0.16, 0.95, 0);
      this.body.add(hip);
      box(0.2, 0.4, 0.22, 0, -0.2, 0, this.mats.dark, hip);
      const knee = new THREE.Group();
      knee.position.set(0, -0.4, 0);
      hip.add(knee);
      box(0.18, 0.38, 0.2, 0, -0.19, 0, this.mats.main, knee);
      box(0.2, 0.1, 0.22, 0, -0.36, 0.01, this.mats.gold, knee);          // knee plate
      box(0.24, 0.16, 0.36, 0, -0.44, 0.06, this.mats.steel, knee);       // boot
      this.legs.push({ hip, knee, side: s });
    }

    // wing pack
    this.pack = new THREE.Group();
    this.pack.position.set(0, 1.36, -0.24);
    this.body.add(this.pack);
    box(0.5, 0.34, 0.18, 0, 0, 0, this.mats.dark, this.pack);
    box(0.52, 0.08, 0.2, 0, 0.16, 0, this.mats.gold, this.pack);
    this.nozzles = [];
    this.flames = [];
    for (const s of [-1, 1]) {
      const n = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.26, 8), this.mats.steel);
      n.position.set(s * 0.17, -0.28, -0.02);
      n.castShadow = true;
      this.pack.add(n);
      this.nozzles.push(n);
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.17, 1.15, 8), this.mats.jet);
      f.position.set(s * 0.19, -0.95, -0.02);
      f.rotation.x = Math.PI;
      f.rotation.z = s * 0.16;
      f.visible = false;
      this.pack.add(f);
      this.flames.push(f);
    }
    // folded wing blades
    for (const s of [-1, 1]) {
      const w = box(0.06, 0.5, 0.16, s * 0.28, 0.18, -0.02, this.mats.gold, this.pack);
      w.rotation.z = s * 0.35;
    }

    // mag-line spool on the left wrist
    this.spool = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 8), this.mats.gold);
    this.spool.rotation.z = Math.PI / 2;
    this.spool.position.set(-0.02, -0.44, 0.02);
    this.arms[0].elbow.add(this.spool);

    // rifle in the right hand
    const gun = new THREE.Group();
    box(0.08, 0.1, 0.5, 0, 0, 0, this.mats.steel, gun);
    box(0.06, 0.06, 0.26, 0, 0.02, -0.36, this.mats.dark, gun);
    box(0.05, 0.14, 0.08, 0, -0.12, -0.02, this.mats.dark, gun);
    box(0.09, 0.06, 0.1, 0, 0.06, 0.1, this.mats.gold, gun);
    gun.position.set(0.02, -0.44, 0.16);
    this.arms[1].elbow.add(gun);

    this.root.traverse(o => { if (o.isMesh) o.castShadow = true; });

    this.phase = Math.random() * 6.28;
    this.lean = 0;
    this.dip = 0;
    this.jetAmt = 0;
    this.aimPitch = 0;
  }

  // state: { speed, onGround, jetting, sliding, vel, aimPitch, crouch }
  animate(dt, st) {
    const spd = st.speed || 0;
    const runK = Math.min(1, spd / 7);
    this.phase += dt * (2.2 + spd * 1.55);
    const swing = Math.sin(this.phase);
    const swing2 = Math.sin(this.phase + Math.PI);

    this.jetAmt += ((st.jetting ? 1 : 0) - this.jetAmt) * Math.min(1, dt * 9);

    // landing dip and lean are driven from outside by writing this.dip / this.lean
    this.dip = Math.max(0, this.dip - dt * 3.2);
    this.lean += (((st.speed || 0) / 9) * 0.16 + (st.sliding ? 0.1 : 0) - this.lean) * Math.min(1, dt * 6);

    this.body.position.y = -this.dip + Math.sin(this.phase * 2) * 0.012 * runK;
    this.body.rotation.x = this.lean - this.jetAmt * 0.12;
    this.body.rotation.z = st.sliding ? 0.12 : 0;

    const air = !st.onGround;
    if (st.sliding) {
      // slide pose: legs forward, body low
      this.body.position.y -= 0.42;
      this.body.rotation.x = -0.32;
      this.legs[0].hip.rotation.x = 0.95; this.legs[0].knee.rotation.x = -0.7;
      this.legs[1].hip.rotation.x = 0.55; this.legs[1].knee.rotation.x = -1.2;
      this.arms[0].shoulder.rotation.x = -0.5; this.arms[1].shoulder.rotation.x = -0.9;
    } else if (this.jetAmt > 0.35 || air) {
      // airborne: legs trail, arms out for balance
      const tuck = 0.35 + this.jetAmt * 0.35;
      this.legs[0].hip.rotation.x = -tuck; this.legs[0].knee.rotation.x = 0.75;
      this.legs[1].hip.rotation.x = -tuck * 0.6; this.legs[1].knee.rotation.x = 0.45;
      this.arms[0].shoulder.rotation.x = -0.5 - this.jetAmt * 0.25;
      this.arms[1].shoulder.rotation.x = -0.75 - this.jetAmt * 0.1;
      this.arms[0].shoulder.rotation.z = 0.25 + this.jetAmt * 0.3;
      this.arms[1].shoulder.rotation.z = -0.25 - this.jetAmt * 0.3;
      this.arms[0].elbow.rotation.x = -0.4;
      this.arms[1].elbow.rotation.x = -0.6;
    } else {
      // run cycle
      this.legs[0].hip.rotation.x = swing * 0.85 * runK;
      this.legs[1].hip.rotation.x = swing2 * 0.85 * runK;
      this.legs[0].knee.rotation.x = Math.max(0, -swing) * 1.1 * runK;
      this.legs[1].knee.rotation.x = Math.max(0, -swing2) * 1.1 * runK;
      this.arms[0].shoulder.rotation.x = swing2 * 0.55 * runK - 0.15;
      this.arms[1].shoulder.rotation.x = swing * 0.25 * runK - 0.5;
      this.arms[0].shoulder.rotation.z = 0.12;
      this.arms[1].shoulder.rotation.z = -0.12;
      this.arms[0].elbow.rotation.x = -0.35;
      this.arms[1].elbow.rotation.x = -0.55;
    }

    // aim the gun arm and head with the pitch
    if (st.aimPitch !== undefined) {
      this.head.rotation.x = THREE.MathUtils.clamp(-st.aimPitch * 0.6, -0.5, 0.5);
      this.arms[1].shoulder.rotation.x = (this.arms[1].shoulder.rotation.x) * 0.4 + (-Math.PI / 2 - st.aimPitch) * 0.6;
    }

    // jet plumes
    const on = this.jetAmt > 0.06;
    for (const f of this.flames) {
      f.visible = on;
      if (on) {
        const k = this.jetAmt * (0.75 + Math.random() * 0.45);
        f.scale.set(0.9 + Math.random() * 0.3, k * 1.5, 0.9 + Math.random() * 0.3);
        f.material.opacity = 0.55 + this.jetAmt * 0.45;
      }
    }
  }

  dispose() {
    this.root.traverse(o => {
      if (o.isMesh) { o.geometry.dispose(); if (o.material.dispose) o.material.dispose(); }
    });
  }
}
