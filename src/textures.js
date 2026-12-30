// Procedural textures: generated on the device, so they cost zero bytes of payload
// and still give surfaces grain, stains and edges that read from a first-person camera.
import * as THREE from '../vendor/three.module.min.js';

function cv(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function rnd(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function noiseOverlay(ctx, size, amount, seed) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const r = rnd(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx, size, count, color, alpha, seed, rmin, rmax) {
  const r = rnd(seed);
  for (let i = 0; i < count; i++) {
    const x = r() * size, y = r() * size, rad = rmin + r() * (rmax - rmin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, color.replace('ALPHA', alpha));
    g.addColorStop(1, color.replace('ALPHA', '0'));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function makeTextures(onStep) {
  const T = {};
  const S = 256;

  // --- plaster wall: warm, patchy, with a faint horizontal seam
  {
    const c = cv(S), x = c.getContext('2d');
    x.fillStyle = '#cbb08a'; x.fillRect(0, 0, S, S);
    blotches(x, S, 26, 'rgba(150,116,84,ALPHA)', 0.30, 7, 18, 70);
    blotches(x, S, 18, 'rgba(232,214,186,ALPHA)', 0.22, 21, 14, 60);
    blotches(x, S, 12, 'rgba(96,78,60,ALPHA)', 0.16, 33, 6, 26);
    noiseOverlay(x, S, 26, 3);
    x.strokeStyle = 'rgba(90,70,52,.16)'; x.lineWidth = 1.5;
    for (let y = 40; y < S; y += 78) { x.beginPath(); x.moveTo(0, y); x.lineTo(S, y); x.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    t.colorSpace = THREE.SRGBColorSpace;
    T.plaster = t;
  }
  onStep && onStep();

  // --- ground: packed dirt with gravel
  {
    const c = cv(S), x = c.getContext('2d');
    x.fillStyle = '#a8845c'; x.fillRect(0, 0, S, S);
    blotches(x, S, 34, 'rgba(120,92,62,ALPHA)', 0.34, 11, 20, 90);
    blotches(x, S, 20, 'rgba(214,188,146,ALPHA)', 0.20, 47, 16, 70);
    const r = rnd(99);
    for (let i = 0; i < 900; i++) {
      const gx = r() * S, gy = r() * S, s = 0.6 + r() * 1.9;
      x.fillStyle = r() > 0.5 ? 'rgba(70,54,38,.5)' : 'rgba(238,220,186,.35)';
      x.fillRect(gx, gy, s, s);
    }
    noiseOverlay(x, S, 20, 5);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    t.colorSpace = THREE.SRGBColorSpace;
    T.ground = t;
  }
  onStep && onStep();

  // --- roof tiles: rows of curved terracotta
  {
    const c = cv(S), x = c.getContext('2d');
    x.fillStyle = '#b58540'; x.fillRect(0, 0, S, S);
    const rowH = 32, tileW = 32;
    for (let ry = 0; ry < S / rowH; ry++) {
      for (let tx = -1; tx < S / tileW + 1; tx++) {
        const ox = (ry % 2) * tileW * 0.5;
        const px = tx * tileW + ox, py = ry * rowH;
        const shade = 0.75 + ((tx * 7 + ry * 13) % 5) * 0.06;
        const g = x.createLinearGradient(px, py, px + tileW, py);
        g.addColorStop(0, `rgba(96,66,26,${0.5})`);
        g.addColorStop(0.35, `rgba(${232 * shade | 0},${192 * shade | 0},${112 * shade | 0},1)`);
        g.addColorStop(0.75, `rgba(${196 * shade | 0},${150 * shade | 0},${78 * shade | 0},1)`);
        g.addColorStop(1, `rgba(88,60,24,${0.55})`);
        x.fillStyle = g;
        x.beginPath();
        x.roundRect ? x.roundRect(px + 1, py + 1, tileW - 2, rowH - 1, [3, 3, 10, 10]) : x.rect(px + 1, py + 1, tileW - 2, rowH - 1);
        x.fill();
      }
      x.fillStyle = 'rgba(78,52,20,.4)';
      x.fillRect(0, ry * rowH + rowH - 2, S, 2);
    }
    noiseOverlay(x, S, 16, 13);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    t.colorSpace = THREE.SRGBColorSpace;
    T.roof = t;
  }
  onStep && onStep();

  // --- stone / concrete (dam, node plinth)
  {
    const c = cv(S), x = c.getContext('2d');
    x.fillStyle = '#9b8d7b'; x.fillRect(0, 0, S, S);
    blotches(x, S, 22, 'rgba(110,100,88,ALPHA)', 0.35, 61, 20, 80);
    blotches(x, S, 14, 'rgba(210,200,184,ALPHA)', 0.22, 67, 16, 60);
    x.strokeStyle = 'rgba(60,54,46,.28)'; x.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      x.beginPath(); x.moveTo(0, i * 52 + 8); x.lineTo(S, i * 52 + 8 - 10); x.stroke();
    }
    const r = rnd(123);
    for (let i = 0; i < 40; i++) {
      x.fillStyle = 'rgba(50,44,38,.18)';
      x.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 22);
    }
    noiseOverlay(x, S, 30, 17);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    t.colorSpace = THREE.SRGBColorSpace;
    T.stone = t;
  }
  onStep && onStep();

  // --- water normal-ish ripple map (used as bump)
  {
    const c = cv(S), x = c.getContext('2d');
    x.fillStyle = '#808080'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 150; i++) {
      const r = rnd(i * 31 + 7);
      const gx = r() * S, gy = r() * S, w = 20 + r() * 90, h = 4 + r() * 12;
      const g = x.createRadialGradient(gx, gy, 0, gx, gy, w);
      g.addColorStop(0, 'rgba(255,255,255,.30)');
      g.addColorStop(1, 'rgba(128,128,128,0)');
      x.save(); x.translate(gx, gy); x.scale(1, h / w); x.translate(-gx, -gy);
      x.fillStyle = g; x.beginPath(); x.arc(gx, gy, w, 0, Math.PI * 2); x.fill(); x.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    T.water = t;
  }
  onStep && onStep();

  // --- striped market canopy: cream alternating with a colour, hem shadow at the bottom
  {
    for (const [key, col] of [['canopyA', '#2f7f86'], ['canopyB', '#a8433a']]) {
      const c = cv(S), x = c.getContext('2d');
      x.fillStyle = '#e9dfc4'; x.fillRect(0, 0, S, S);
      const bands = 8, bw = S / bands;
      for (let i = 0; i < bands; i++) {
        if (i % 2 === 0) continue;
        x.fillStyle = col;
        x.fillRect(i * bw, 0, bw, S);
      }
      // shade so it is not flat
      const g = x.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0, 'rgba(255,255,255,0.22)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.0)');
      g.addColorStop(1, 'rgba(0,0,0,0.28)');
      x.fillStyle = g; x.fillRect(0, 0, S, S);
      noiseOverlay(x, S, 10, 6);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
      t.colorSpace = THREE.SRGBColorSpace;
      T[key] = t;
    }
  }
  onStep && onStep();

  // --- falling water: vertical streaks
  {
    const c = cv(S), x = c.getContext('2d');
    x.fillStyle = '#7fa8b3'; x.fillRect(0, 0, S, S);
    const r = rnd(311);
    // streaks are drawn three times (offset by one tile) so the texture tiles
    // seamlessly top to bottom: a wrap seam showed up as a hard line across the falls
    for (let i = 0; i < 220; i++) {
      const sx = r() * S, sy = r() * S, len = 20 + r() * 90, w = 0.7 + r() * 2.6;
      const alpha = 0.28 + r() * 0.42;
      for (const dy of [-S, 0, S]) {
        const y0 = sy + dy;
        if (y0 + len < 0 || y0 > S) continue;
        const g = x.createLinearGradient(sx, y0, sx, y0 + len);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.35, 'rgba(240,252,255,' + alpha + ')');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g;
        x.fillRect(sx, y0, w, len);
      }
    }
    // soft patches, drawn wrapped so the tile has no visible edge
    for (let i = 0; i < 10; i++) {
      const px = r() * S, py = r() * S, rad = 20 + r() * 70;
      for (const dy of [-S, 0, S]) {
        const g = x.createRadialGradient(px, py + dy, 0, px, py + dy, rad);
        g.addColorStop(0, 'rgba(214,246,255,0.16)');
        g.addColorStop(1, 'rgba(214,246,255,0)');
        x.fillStyle = g;
        x.beginPath(); x.arc(px, py + dy, rad, 0, Math.PI * 2); x.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    t.colorSpace = THREE.SRGBColorSpace;
    T.fall = t;
  }
  onStep && onStep();

  // --- soft radial sprite for particles / dust / muzzle
  {
    const c = cv(64), x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    T.glow = new THREE.CanvasTexture(c);
    T.glow.colorSpace = THREE.SRGBColorSpace;
  }
  onStep && onStep();

  return T;
}
