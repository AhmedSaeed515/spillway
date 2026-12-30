// Keyboard, mouse and touch. Touch is a first-class control scheme, not a fallback.
export class Input {
  constructor() {
    this.keys = new Set();
    this.lookX = 0; this.lookY = 0;
    this.mouseDown = [false, false, false];
    this.locked = false;
    this.touch = { moveX: 0, moveZ: 0, stickId: null, lookId: null, lookX: 0, lookY: 0 };
    this.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
    this.onPause = null;
    this.enabled = false;
  }

  attach(canvas, dom) {
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      this.keys.add(e.code);
      if (['Space', 'KeyE', 'KeyC', 'KeyF', 'KeyX', 'KeyR', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseDown = [false, false, false]; });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.mouseDown[e.button] = true;
      if (!this.locked && e.pointerType !== 'touch') canvas.requestPointerLock?.();
    });
    addEventListener('mouseup', (e) => { this.mouseDown[e.button] = false; });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked) { this.lookX += e.movementX; this.lookY += e.movementY; }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked && this.onPause) this.onPause();
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.bindTouch(dom);
  }

  bindTouch(dom) {
    const stickZone = dom.querySelector('#stick-zone');
    const stick = dom.querySelector('#stick');
    const lookZone = dom.querySelector('#look-zone');

    const setStick = (dx, dy) => {
      const r = 46;
      const len = Math.hypot(dx, dy);
      const k = len > r ? r / len : 1;
      stick.firstElementChild.style.transform = `translate(${dx * k}px,${dy * k}px)`;
      const nx = (dx * k) / r, ny = (dy * k) / r;
      this.touch.moveX = Math.max(-1, Math.min(1, nx));
      this.touch.moveZ = Math.max(-1, Math.min(1, -ny));
    };
    stickZone.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.touch.stickId = e.pointerId;
      // capture can throw when the pointer is already gone; movement must not
      // depend on it, so the stick still tracks without capture
      try { stickZone.setPointerCapture(e.pointerId); } catch (_) {}
      const r = stickZone.getBoundingClientRect();
      this.touch.originX = r.left + r.width / 2;
      this.touch.originY = r.top + r.height / 2;
      setStick(e.clientX - this.touch.originX, e.clientY - this.touch.originY);
    });
    stickZone.addEventListener('pointermove', (e) => {
      if (this.touch.stickId !== e.pointerId) return;
      e.preventDefault();
      setStick(e.clientX - this.touch.originX, e.clientY - this.touch.originY);
    });
    const endStick = (e) => {
      if (this.touch.stickId !== e.pointerId) return;
      this.touch.stickId = null;
      this.touch.moveX = this.touch.moveZ = 0;
      stick.firstElementChild.style.transform = 'translate(0,0)';
    };
    stickZone.addEventListener('pointerup', endStick);
    stickZone.addEventListener('pointercancel', endStick);

    lookZone.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.touch.lookId = e.pointerId;
      this.touch.lastX = e.clientX; this.touch.lastY = e.clientY;
      try { lookZone.setPointerCapture(e.pointerId); } catch (_) {}
    });
    lookZone.addEventListener('pointermove', (e) => {
      if (this.touch.lookId !== e.pointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.touch.lastX;
      const dy = e.clientY - this.touch.lastY;
      this.touch.lastX = e.clientX; this.touch.lastY = e.clientY;
      this.lookX += dx * 1.35;
      this.lookY += dy * 1.35;
    });
    const endLook = (e) => { if (this.touch.lookId === e.pointerId) this.touch.lookId = null; };
    lookZone.addEventListener('pointerup', endLook);
    lookZone.addEventListener('pointercancel', endLook);

    // the fire button doubles as an aim pad: the thumb that fires also turns the
    // camera, so he never has to lift off to reach the look area. the pointer id
    // is tracked so the stick thumb and this thumb never fight over one handler.
    const fireEl = dom.querySelector('#t-fire');
    if (fireEl) {
      const FIRE_SENS = 0.62;   // finer than the look area: aiming, not whipping round
      let fireId = null, fx = 0, fy = 0;
      fireEl.addEventListener('pointerdown', (e) => {
        if (!this.enabled) return;
        e.preventDefault(); e.stopPropagation();
        fireEl.classList.add('down');
        this.touchBtn.fire = true;
        fireId = e.pointerId; fx = e.clientX; fy = e.clientY;
        try { fireEl.setPointerCapture(e.pointerId); } catch (_) {}
      });
      fireEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== fireId) return;
        e.preventDefault();
        const dx = e.clientX - fx, dy = e.clientY - fy;
        fx = e.clientX; fy = e.clientY;
        this.lookX += dx * 1.35 * FIRE_SENS;
        this.lookY += dy * 1.35 * FIRE_SENS;
      });
      const fireUp = (e) => {
        if (e.pointerId !== fireId) return;
        fireId = null;
        fireEl.classList.remove('down');
        this.touchBtn.fire = false;
      };
      fireEl.addEventListener('pointerup', fireUp);
      fireEl.addEventListener('pointercancel', fireUp);
      fireEl.addEventListener('lostpointercapture', fireUp);
    }

    const hold = (id, onDown, onUp) => {
      const el = dom.querySelector(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('down'); onDown(); });
      const up = (e) => { e.preventDefault(); el.classList.remove('down'); onUp && onUp(); };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    };
    this.touchBtn = {};
    hold('#t-jets', () => this.touchBtn.jets = true, () => this.touchBtn.jets = false);
    hold('#t-aim', () => this.touchBtn.ads = true, () => this.touchBtn.ads = false);
    hold('#t-line', () => this.tap('line'));
    hold('#t-brake', () => this.tap('brake'));
    hold('#t-slide', () => this.tap('slide'));
    hold('#t-kick', () => this.tap('kick'));
    hold('#t-burst', () => this.tap('burst'));
    hold('#t-reload', () => this.tap('reload'));
    hold('#t-swap', () => this.tap('swap'));
    hold('#t-view', () => this.tap('view'));
  }

  tap(name) {
    this.taps = this.taps || [];
    this.taps.push(name);
  }

  // map input state onto the player each frame
  apply(player) {
    const k = this.keys;
    const useTouch = this.isTouch && this.touch.stickId !== null;
    let mx = 0, mz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) mz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) mz -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (useTouch) { mx = this.touch.moveX; mz = this.touch.moveZ; }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }

    const p = player.input;
    p.moveX = mx; p.moveZ = mz;
    p.lookX = this.lookX; p.lookY = this.lookY;
    this.lookX = 0; this.lookY = 0;
    p.fire = this.mouseDown[0] || !!this.touchBtn?.fire;
    p.ads = this.mouseDown[2] || !!this.touchBtn?.ads;
    p.jets = k.has('Space') || !!this.touchBtn?.jets;
    p.brake = k.has('ShiftLeft') || k.has('ShiftRight') || this.hasTap('brake');
    p.slide = k.has('KeyC') || this.hasTap('slide');
    p.kick = k.has('KeyF') || this.hasTap('kick');
    p.burst = k.has('KeyX') || this.hasTap('burst');
    p.reload = k.has('KeyR') || this.hasTap('reload');
    p.swap = k.has('KeyQ') || this.hasTap('swap');
    p.line = k.has('KeyE') || this.hasTap('line');
    p.view = k.has('KeyV') || this.hasTap('view');
    this.taps = [];
  }

  hasTap(name) { return this.taps && this.taps.includes(name); }

  get sens() { return this.isTouch ? 0.0026 : 0.0022; }
}
