// Boot, staged loading, menu, and the loop.
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG, PALETTE } from './config.js';
import { makeTextures } from './textures.js';
import { Level } from './level.js';
import { Player } from './player.js';
import { Weapon } from './weapon.js';
import { Effects } from './effects.js';
import { Match } from './match.js';
import { HUD } from './hud.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { loadBody } from './body.js';
import { batchStatic } from './batch.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#c');
const isMobile = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
const quality = { shadows: !isMobile, pixelRatio: Math.min(devicePixelRatio || 1, isMobile ? 2 : 2), scale: 1 };

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance', alpha: false });
renderer.setPixelRatio(quality.pixelRatio);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.24;
renderer.shadowMap.enabled = quality.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(PALETTE.fog, CONFIG.fogNear, CONFIG.fogFar);
const camera = new THREE.PerspectiveCamera(78, innerWidth / innerHeight, 0.06, 900);
scene.add(camera);

// the viewmodel lives in its own scene so the gun never clips through a wall
const viewScene = new THREE.Scene();
const viewCam = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.01, 5);
viewScene.add(new THREE.HemisphereLight(0xffe8cc, 0x50463c, 1.1));
const viewSun = new THREE.DirectionalLight(0xffd7ae, 2.0);
viewSun.position.set(-1, 1.4, 1.2);
viewScene.add(viewSun);

// ---- lights
// three sources: a warm low sun from the left, a cool fill from the right, and
// a cool rim from behind the subject so the crews read against the buildings.
// the ground half of the hemisphere is the channel water's teal, not sand: the
// bounce off the water is what stops the shade going grey.
const hemi = new THREE.HemisphereLight(0xffe6c4, 0x3f6a66, 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffc07a, 2.6);
sun.position.set(-64, 30, -30);
sun.castShadow = quality.shadows;
if (quality.shadows) {
  sun.shadow.mapSize.set(1024, 1024);
  const d = 70;
  sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
  sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 200;
  sun.shadow.bias = -0.0012;
}
scene.add(sun);
scene.add(sun.target);
const fill = new THREE.DirectionalLight(0x9fc4d8, 0.82);
fill.position.set(56, 38, 40);
scene.add(fill);
// the rim: cool, high, from the far side of the node, so it edges helmets and
// shoulders instead of washing the face the player is looking at
const rim = new THREE.DirectionalLight(0xcfe8ff, 0.95);
rim.position.set(10, 34, -80);
scene.add(rim);
// teal bounce up off the water, the same trick the reference uses
const bounce = new THREE.DirectionalLight(0x2e8a94, 0.28);
bounce.position.set(0, -18, 34);
scene.add(bounce);

// ---- boot / staged load
const boot = { fill: $('#bar-fill'), pct: $('#boot-pct'), step: $('#boot-step') };
const steps = [
  ['opening the gate', () => { texRef.tex = makeTextures(); }],
  ['carving the town', () => { texRef.level = new Level(scene, texRef.tex); }],
  ['hanging the lights', () => { scene.environment = null; }],
  ['arming the rifle', () => { texRef.fx = new Effects(scene, texRef.tex.glow); }],
  ['batching the town', () => { texRef.batch = /nobatch/.test(location.search) ? { skipped: true } : batchStatic(scene); }],
  ['unpacking the pilot', async () => { await loadBody(); }],
  ['waking the crews', () => { texRef.player = new Player(scene, camera); texRef.weapon = new Weapon(camera, texRef.fx, viewScene, viewCam); }],
  ['compiling shaders', () => { renderer.compile(scene, camera); }],
];
const texRef = {};

async function load() {
  for (let i = 0; i < steps.length; i++) {
    const [label, fn] = steps[i];
    boot.step.textContent = label + '…';
    const pct0 = Math.round((i / steps.length) * 100);
    boot.fill.style.width = pct0 + '%';
    boot.pct.textContent = pct0 + '%';
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 90)));
    await fn();
    await new Promise(r => requestAnimationFrame(r));
    const pct = Math.round(((i + 1) / steps.length) * 100);
    boot.fill.style.width = pct + '%';
    boot.pct.textContent = pct + '%';
  }
  boot.step.textContent = 'ready';
  boot.fill.style.width = '100%';
  boot.pct.textContent = '100%';
  await new Promise(r => setTimeout(r, 260));
  $('#boot').classList.add('hidden');
}

// ---- world objects
let level, fx, player, weapon, match, hud, input, audio;
let menuCamSpot = null;
let state = 'boot';   // boot | menu | play | end | paused
let menuAngle = 0;
let paused = false;

function setupAfterLoad() {
  level = texRef.level;
  fx = texRef.fx;
  player = texRef.player;
  weapon = texRef.weapon;
  hud = new HUD();
  input = new Input();
  if (new URLSearchParams(location.search).has('touch')) input.isTouch = true;
  document.body.classList.toggle('touch', input.isTouch);
  input.attach(canvas, document);
  audio = new Audio();
  match = new Match(scene, level, player, fx);

  document.querySelectorAll('[data-name]').forEach(el => { el.textContent = CONFIG.name; });
  document.title = CONFIG.name + ' — 3v3 node arena';
  $('#menu-hint').textContent = input.isTouch
    ? 'left stick move · drag to look · FIRE / JETS / LINE buttons'
    : 'WASD move · mouse look · SPACE jets · E mag-line · SHIFT brake · C slide · F kick';

  $('#btn-play').addEventListener('click', () => startMatch());
  $('#btn-again').addEventListener('click', () => { hud.hideEnd(); startMatch(); });
  $('#btn-menu').addEventListener('click', () => { hud.hideEnd(); enterMenu(); });
  $('#btn-help').addEventListener('click', () => { $('#help').classList.remove('hidden'); });
  $('#btn-view').addEventListener('click', () => toggleView());
  $('#btn-help-close').addEventListener('click', () => { $('#help').classList.add('hidden'); });
  $('#btn-quality').addEventListener('click', (e) => {
    quality.shadows = !quality.shadows;
    renderer.shadowMap.enabled = quality.shadows;
    sun.castShadow = quality.shadows;
    scene.traverse(o => { if (o.isMesh && o.material) o.material.needsUpdate = true; });
    e.target.textContent = 'QUALITY: ' + (quality.shadows ? 'HIGH' : 'FAST');
  });
  $('#keys-desktop').classList.toggle('hidden', input.isTouch);
  $('#keys-touch').classList.toggle('hidden', !input.isTouch);

  input.onPause = () => { if (state === 'play') pauseGame(); };
  addEventListener('resize', onResize);
  addEventListener('orientationchange', () => setTimeout(onResize, 180));

  // debug hooks for automated frames
  window.__game = {
    start: () => startMatch(),
    state: () => state,
    player, weapon, match, camera, scene, level, input,
    frameTime: () => {
      if (!frameTimes.length) return { n: 0 };
      const s = [...frameTimes].sort((a, b) => a - b);
      const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
      return { n: frameTimes.length, avgMs: +avg.toFixed(2), medianMs: +s[s.length >> 1].toFixed(2), worstMs: +s[s.length - 1].toFixed(2), p95Ms: +s[Math.floor(s.length * 0.95)].toFixed(2) };
    },
    stats: () => ({ fps, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, texs: renderer.info.memory.textures, batch: texRef.batch }),
    pose(opts = {}) {
      if (opts.pos) player.pos.set(opts.pos[0], opts.pos[1], opts.pos[2]);
      if (opts.yaw !== undefined) player.yaw = opts.yaw;
      if (opts.pitch !== undefined) player.pitch = opts.pitch;
      if (opts.vel) player.vel.set(opts.vel[0], opts.vel[1], opts.vel[2]);
      if (opts.fuel !== undefined) player.fuel = opts.fuel;
      player.update(0.0001, level, match.actors, clock.elapsedTime, fx);
    },
    setInput(obj) { Object.assign(player.input, obj); },
    swap: () => switchWeapon(),
    get hud() { return hud; },
    aimAtEnemy(i = 0) {
      const e = match.themTeam[i];
      if (!e) return;
      const d = e.chestPos().sub(player.eyePos());
      player.yaw = Math.atan2(-d.x, -d.z);
      player.pitch = Math.asin(d.y / d.length());
    },
  };
}

// swap the weapon: viewmodel, held prop, HUD and the touch button all follow
function switchWeapon() {
  if (!weapon || !player) return;
  const next = weapon.kind === 'rifle' ? 'shotgun' : 'rifle';
  weapon.setKind(next);
  if (player.character) player.character.setWeapon(next);
  const btn = document.querySelector('#t-swap');
  if (btn) btn.textContent = (next === 'rifle' ? 'SHOTGUN' : 'RIFLE');
  const name = document.querySelector('#weapon-name');
  if (name) name.textContent = weapon.S.name;
  audio.reload();
}

function onResize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  viewCam.aspect = camera.aspect;
  viewCam.updateProjectionMatrix();
}

renderer.autoClear = false;
// frame-time sampler: how long the draw call itself takes, independent of vsync
const frameTimes = [];
function renderFrame() {
  const t0 = performance.now();
  renderer.clear();
  renderer.render(scene, camera);
  if (weapon) {
    weapon.group.visible = (state === 'play' || state === 'end') && player && !player.thirdPerson;
    if (weapon.group.visible) {
      viewCam.fov = camera.fov;
      viewCam.aspect = camera.aspect;
      viewCam.updateProjectionMatrix();
      renderer.clearDepth();
      renderer.render(viewScene, viewCam);
    }
  }
  if (state === 'play') {
    frameTimes.push(performance.now() - t0);
    if (frameTimes.length > 240) frameTimes.shift();
  }
}

function toggleView() {
  if (!player) return;
  player.thirdPerson = !player.thirdPerson;
  player.camPos = null;
  const b = $('#btn-view');
  if (b) b.textContent = 'VIEW: ' + (player.thirdPerson ? 'THIRD' : 'FIRST');
  hud && hud.alert(player.thirdPerson ? 'THIRD PERSON' : 'FIRST PERSON', 1.2);
}

function enterMenu() {
  state = 'menu';
  hud && hud.hide();
  hud && hud.hideEnd();
  $('#touch').classList.add('hidden');
  $('#menu').classList.remove('hidden');
  if (input) input.enabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  if (audio) audio.setJet(false);
}

function pauseGame() {
  if (state !== 'play') return;
  paused = true;
  state = 'paused';
  $('#menu').classList.remove('hidden');
  $('#touch').classList.add('hidden');
  $('#btn-play').textContent = 'RESUME';
  input.enabled = false;
  audio.setJet(false);
}

function startMatch() {
  if (!hud) setupAfterLoad();
  audio.start(); audio.resume();
  if (state === 'paused') {
    state = 'play'; paused = false;
    $('#menu').classList.add('hidden');
    $('#touch').classList.toggle('hidden', !input.isTouch);
    hud.show();
    input.enabled = true;
    if (!input.isTouch) canvas.requestPointerLock?.();
    return;
  }
  match.reset();
  hud.hideEnd();
  hud.show();
  $('#menu').classList.add('hidden');
  $('#help').classList.add('hidden');
  $('#touch').classList.toggle('hidden', !input.isTouch);
  $('#btn-play').textContent = 'DEPLOY';
  input.enabled = true;
  state = 'play';
  if (!input.isTouch) canvas.requestPointerLock?.();
  hud.alert('HOLD NODE 09', 2.4);
  audio.capture();
}

// ---- dust motes for air
let dust;
function buildDust() {
  const n = 260;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    p[i * 3] = (Math.random() - 0.5) * 120;
    p[i * 3 + 1] = Math.random() * 26;
    p[i * 3 + 2] = (Math.random() - 0.5) * 120;
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  dust = new THREE.Points(g, new THREE.PointsMaterial({
    map: texRef.tex ? texRef.tex.glow : null, color: 0xffd9a8, size: 0.16, transparent: true,
    opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  dust.frustumCulled = false;
  scene.add(dust);
}

// ---- loop
const clock = new THREE.Clock();
let acc = 0;
const camChest = new THREE.Vector3();
let lastHp = 100;
let frames = 0, fpsT = 0, fps = 60;
let endDelay = 0;

function loop() {
  requestAnimationFrame(loop);
  const raw = clock.getDelta();
  const dt = Math.min(0.05, raw);
  const t = clock.elapsedTime;

  if (state === 'boot') { renderFrame(); return; }

  if (state === 'menu' || state === 'paused') {
    menuAngle += dt * 0.06;
    if (player) {
      const ch = player.character;
      ch.root.visible = true;
      const cz = 9;
      const cx = -2.6;
      ch.root.position.set(cx, 0.35, cz);
      ch.root.rotation.y = Math.PI + Math.sin(menuAngle * 0.5) * 0.45;   // face the camera on the menu
      ch.animate(dt, { speed: 0, onGround: true, jetting: false, sliding: false, aimPitch: 0 });
      const r = 4.3;
      const focus = new THREE.Vector3(cx, 1.05, cz);
      const spotAt = a => new THREE.Vector3(cx + Math.sin(a) * r, 2.05, cz + Math.cos(a) * r);
      const clear = (sp) => {
        const dir = sp.clone().sub(focus); const len = dir.length(); dir.normalize();
        return !level.raycast(focus, dir, len - 0.25);
      };
      if (!menuCamSpot || !clear(menuCamSpot)) {
        for (let i = 0; i < 8; i++) {
          const sp = spotAt(menuAngle * 0.12 + i * Math.PI / 4);
          if (clear(sp)) { menuCamSpot = sp; break; }
        }
      }
      if (window.__menuCamOverride) camera.position.set(...window.__menuCamOverride);
      else camera.position.copy(menuCamSpot || spotAt(menuAngle * 0.12));
      camera.lookAt(window.__menuLook ? new THREE.Vector3(...window.__menuLook) : focus);
    } else {
      const r = 54;
      camera.position.set(Math.cos(menuAngle) * r, 25 + Math.sin(menuAngle * 0.7) * 3, Math.sin(menuAngle) * r);
      camera.lookAt(0, 7, 0);
    }
    camera.fov = 52; camera.updateProjectionMatrix();
    level && level.update(t, dt);
    fx && fx.update(dt);
    if (dust) dust.rotation.y = t * 0.006;
    renderFrame();
    return;
  }

  if (state === 'play' || state === 'end') {
    // input -> player
    input.apply(player);
    player.look(player.input.lookX, player.input.lookY, input.sens);
    // one-shot abilities
    if (player.input.view) toggleView();
    if (player.input.line) player.tryLine(level, match.actors, t);
    if (player.input.kick) {
      const hit = player.doKick(match.actors, t);
      if (hit) { audio.kick(); hud.hit(!hit.alive, false); }
      else audio.kick();
    }
    if (player.input.burst) { player.doBurst(match.actors, t, fx); audio.burst(); }
    if (player.input.brake && player.cd.brake > CONFIG.brakeCooldown - 0.06) audio.brake();
    if (player.input.line && player.line) audio.line();
    if (player.input.reload) weapon.startReload();
    if (player.input.swap) switchWeapon();

    // fire
    if (player.input.fire && player.alive) {
      const r = weapon.fire(player, match.actors, level, t);
      if (r) {
        audio.shot();
        if (r.hit) { hud.hit(r.killed, r.headshot); r.killed ? audio.kill() : audio.hit();
          if (r.killed) match.pushFeed('us', 'you eliminated ' + r.actor.name); }
      }
    }

    player.update(dt, level, match.actors, t, fx);
    // the camera pulls in when he hugs a wall, so fade his own body out before it
    // fills the screen: solid past 1.2 m, gone by 0.5 m
    if (player.character) {
      // measure to the chest, not the boots: the camera sits at head height
      camChest.set(player.pos.x, player.pos.y + 1.1, player.pos.z);
      const cd = camera.position.distanceTo(camChest);
      player.character.setNearFade(THREE.MathUtils.clamp((cd - 0.5) / 0.7, 0, 1));
    }
    for (const b of match.bots) b.update(dt, level, match.actors, t, fx, match);
    match.update(dt, t);
    weapon.update(dt, player);
    fx.update(dt);
    level.update(t, dt);
    audio.setJet(player.input.jets && player.fuel > 1 && player.alive, 0.8);

    // damage feedback
    if (player.health < lastHp - 0.4) { audio.hurt(); player.hitFlash = 1; }
    lastHp = player.health;

    hud.update(match, player, weapon, dt);

    if (match.over && state === 'play') {
      state = 'end';
      endDelay = 1.1;
      if (input.isTouch) $('#touch').classList.add('hidden');
      document.exitPointerLock?.();
      audio.setJet(false);
    }
    if (state === 'end') {
      endDelay -= dt;
      if (endDelay <= 0 && $('#end').classList.contains('hidden')) {
        hud.end(match.winner === 'us', match);
        input.enabled = false;
      }
    }

    if (dust) dust.rotation.y = t * 0.01;
    renderFrame();
  }

  // fps readout
  frames++; fpsT += raw;
  if (fpsT > 0.5) {
    fps = Math.round(frames / fpsT); frames = 0; fpsT = 0;
    const el = $('#menu-fps'); if (el) el.textContent = fps + ' FPS';
  }
}

// ---- go
load().then(() => {
  setupAfterLoad();
  buildDust();
  enterMenu();
  loop();
});

// ---- ?diag=1: an on-screen readout for phone layout reports. Prints the CSS
// viewport, the body classes and every control box, and names any two that
// intersect, so a screenshot from a real device settles the layout question.
if (/[?&]diag=1/.test(location.search)) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:6px;top:6px;z-index:99999;font:11px/1.4 ui-monospace,Menlo,monospace;' +
    'color:#8dffb0;background:rgba(0,0,0,.82);padding:7px 9px;border:1px solid #8dffb0;border-radius:4px;' +
    'white-space:pre;pointer-events:none;max-width:97vw';
  document.body.appendChild(box);
  const ids = ['t-fire', 't-jets', 't-line', 't-brake', 't-slide', 't-kick', 't-burst', 't-reload', 't-swap', 't-view', 't-aim'];
  const tick = () => {
    const boxes = {};
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el && el.getClientRects().length) {
        const r = el.getBoundingClientRect();
        boxes[id] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      }
    }
    const ammoEl = document.querySelector('#hud .ammo');
    if (ammoEl) { const r = ammoEl.getBoundingClientRect(); boxes.ammo = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }
    const hits = [];
    const ks = Object.keys(boxes);
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
      const a = boxes[ks[i]], b = boxes[ks[j]];
      const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (ox > 0 && oy > 0) hits.push(ks[i] + ' X ' + ks[j]);
    }
    const ammo = boxes.ammo ? boxes.ammo.x + ',' + boxes.ammo.y + ' ' + boxes.ammo.w + 'x' + boxes.ammo.h : 'n/a';
    box.textContent = 'SPILLWAY diag\n' +
      'viewport ' + innerWidth + 'x' + innerHeight + '  dpr ' + (devicePixelRatio || 1) + '\n' +
      'body "' + document.body.className + '"\n' +
      'controls ' + Object.keys(boxes).length + '  ammo ' + ammo + '\n' +
      'overlaps: ' + (hits.length ? hits.join(', ') : 'none');
  };
  tick();
  setInterval(tick, 500);
  addEventListener('resize', tick);
}
