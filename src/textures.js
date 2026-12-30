// Procedural textures: generated on the device, so they cost zero bytes of payload.
// Designed to be read on a phone at gameplay distance: strong value steps and clear
// shapes (stone joints, plank edges, tile arcs) instead of fine grain that only
// resolves on a desktop monitor. Each surface also gets a bump map so the low sun
// catches joints and edges instead of lighting flat colour.
import * as THREE from '../vendor/three.module.min.js';

function cv(size, h) {
  const c = document.createElement('canvas');
  c.width = size; c.height = h || size;
  return c;
}

function rnd(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// grain. the old version read the whole canvas back with getImageData, which cost
// seconds on a software canvas; this draws a cached noise tile over the top instead.
let _noiseTile = null;
function noiseTile() {
  if (_noiseTile) return _noiseTile;
  const S = 128, c = cv(S), x = c.getContext('2d');
  const img = x.createImageData(S, S), d = img.data, r = rnd(1234);
  for (let i = 0; i < d.length; i += 4) {
    const v = 128 + (r() - 0.5) * 255;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  _noiseTile = c;
  return c;
}

function noiseOverlay(ctx, size, amount, seed) {
  ctx.save();
  ctx.globalAlpha = Math.min(0.42, (amount / 255) * 1.7);
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = ctx.createPattern(noiseTile(), 'repeat');
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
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

// speckle: small light/dark chips. kept sparse and low-alpha so it reads as
// stone grain rather than television static.
function speckle(ctx, size, n, a, seed) {
  const r = rnd(seed);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = r() < 0.5
      ? `rgba(255,246,226,${a})` : `rgba(34,26,18,${a})`;
    const s = 1 + r() * 2.4;
    ctx.fillRect(r() * size, r() * size, s, s);
  }
}

function roundRect(x, px, py, w, h, r) {
  if (x.roundRect) { x.beginPath(); x.roundRect(px, py, w, h, r); x.fill(); return; }
  x.beginPath();
  x.moveTo(px + r, py);
  x.lineTo(px + w - r, py); x.quadraticCurveTo(px + w, py, px + w, py + r);
  x.lineTo(px + w, py + h - r); x.quadraticCurveTo(px + w, py + h, px + w - r, py + h);
  x.lineTo(px + r, py + h); x.quadraticCurveTo(px, py + h, px, py + h - r);
  x.lineTo(px, py + r); x.quadraticCurveTo(px, py, px + r, py);
  x.closePath(); x.fill();
}

// colour map -> bump map. half resolution is plenty: the bump only has to carry
// the big value steps (joints, plank edges, tile lips), and it saves texture memory
// on a phone that is already holding the albedo.
function bumpOf(canvas, size) {
  const s = size || Math.min(256, canvas.width);
  const c = cv(s);
  const x = c.getContext('2d');
  x.drawImage(canvas, 0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 2;
  return t;
}

function srgbTex(canvas, aniso) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso || 8;
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.canvas = canvas;
  return t;
}

export function makeTextures(onStep) {
  const T = {};
  T.bump = {};

  // ---------------------------------------------------------------- plaster wall
  // warm sandstone, cut in courses. The block joints are the thing that reads at
  // phone size: two pixels of dark line against a light block face.
  {
    const S = 512, c = cv(S), x = c.getContext('2d');
    const r = rnd(7);
    x.fillStyle = '#d8c9ab'; x.fillRect(0, 0, S, S);
    const rows = 8, rh = S / rows;
    for (let ry = 0; ry < rows; ry++) {
      const bw = 96 + (ry % 2) * 34;
      const off = (ry % 2) * -bw * 0.5;
      for (let bx = -1; bx * bw + off < S + bw; bx++) {
        const v = Math.round((r() - 0.5) * 30);
        const px = bx * bw + off, py = ry * rh;
        x.fillStyle = `rgb(${232 + v},${218 + v},${190 + v * 0.9})`;
        x.fillRect(px + 2, py + 2, bw - 3, rh - 3);
        // lit top lip, shaded bottom lip: this is what makes it read as cut stone
        x.fillStyle = 'rgba(255,252,240,.42)';
        x.fillRect(px + 2, py + 2, bw - 3, 3);
        x.fillStyle = 'rgba(96,74,50,.26)';
        x.fillRect(px + 2, py + rh - 5, bw - 3, 3);
      }
      // horizontal course joint
      x.fillStyle = 'rgba(96,74,50,.34)';
      x.fillRect(0, ry * rh, S, 2.5);
    }
    blotches(x, S, 16, 'rgba(150,116,80,ALPHA)', 0.16, 21, 30, 110);
    blotches(x, S, 10, 'rgba(246,236,214,ALPHA)', 0.14, 33, 24, 90);
    // rain streaks running down from the courses
    const rs = rnd(91);
    for (let i = 0; i < 9; i++) {
      const px = rs() * S, w = 6 + rs() * 22;
      const g = x.createLinearGradient(px, 0, px + w, 0);
      g.addColorStop(0, 'rgba(120,96,66,0)');
      g.addColorStop(0.5, 'rgba(120,96,66,.14)');
      g.addColorStop(1, 'rgba(120,96,66,0)');
      x.fillStyle = g;
      x.fillRect(px, rs() * 120, w, 200 + rs() * 200);
    }
    speckle(x, S, 700, 0.05, 3);
    noiseOverlay(x, S, 12, 5);
    T.plaster = srgbTex(c);
    T.bump.plaster = bumpOf(c);
  }
  onStep && onStep();

  // ---------------------------------------------------------------- ground paving
  // flagstones, not gravel: 6 x 6 stones per tile with dark joints between them.
  // At the ground's tile size that is roughly 0.9 m stones, which still reads as
  // individual stones from the first-person camera and from across the square.
  {
    const S = 512, c = cv(S), x = c.getContext('2d');
    const r = rnd(11);
    // the joint is the gap between stones, not grout: mid warm grey, and narrow.
    // the old one was near black and twice as wide, which made the grid the
    // strongest thing on the screen.
    x.fillStyle = '#6d6151'; x.fillRect(0, 0, S, S);
    const N = 4, cell = S / N;
    for (let gy = 0; gy < N; gy++) {
      // running bond: every other course slides half a slab, so the eye cannot
      // follow a straight line up the plaza
      const rowOff = (gy % 2) * cell * 0.5;
      for (let gx = -1; gx <= N; gx++) {
        // one material, weathered: narrow spread, with the occasional outlier
        let v = Math.round((r() - 0.5) * 13);
        if (r() < 0.07) v -= 26;
        else if (r() < 0.06) v += 18;
        const grey = r() < 0.22 ? 5 : 0;
        const px = gx * cell + rowOff, py = gy * cell;
        const inset = 1.4 + r() * 1.3;
        x.fillStyle = `rgb(${170 + v - grey},${151 + v - grey * 0.6},${121 + v * 0.82 + grey * 0.5})`;
        roundRect(x, px + inset, py + inset, cell - inset * 2, cell - inset * 2, 5 + r() * 6);
        x.fillStyle = 'rgba(255,246,222,.06)';
        roundRect(x, px + inset + 6, py + inset + 6, cell - inset * 2 - 18, cell * 0.42, 5);
        x.fillStyle = 'rgba(48,36,24,.16)';
        x.fillRect(px + inset + 5, py + cell - inset - 9, cell - inset * 2 - 10, 4);
        if (r() < 0.25) {
          x.strokeStyle = 'rgba(74,58,40,.30)'; x.lineWidth = 1.5;
          x.beginPath();
          x.moveTo(px + 8 + r() * 20, py + 6);
          x.lineTo(px + cell * 0.5, py + cell * 0.55);
          x.lineTo(px + cell - 10 - r() * 18, py + cell - 8);
          x.stroke();
        }
        if (r() < 0.18) {
          x.fillStyle = 'rgba(112,96,72,.38)';
          x.beginPath();
          x.arc(px + 10 + r() * (cell - 30), py + 10 + r() * (cell - 30), 3 + r() * 5, 0, 7);
          x.fill();
        }
      }
    }
    speckle(x, S, 1200, 0.045, 5);
    // large-scale staining laid over the grid so the eye does not find the repeat
    blotches(x, S, 16, 'rgba(88,68,44,ALPHA)', 0.13, 44, 70, 230);
    blotches(x, S, 8, 'rgba(236,220,186,ALPHA)', 0.09, 47, 60, 180);
    noiseOverlay(x, S, 10, 9);
    T.ground = srgbTex(c);
    T.bump.ground = bumpOf(c);
  }
  onStep && onStep();

  // ---------------------------------------------------------------- roof tiles
  {
    const S = 256, c = cv(S), x = c.getContext('2d');
    const r = rnd(13);
    x.fillStyle = '#5e4224'; x.fillRect(0, 0, S, S);
    const N = 8, cell = S / N;
    for (let ry = 0; ry < N; ry++) {
      for (let tx = -1; tx <= N; tx++) {
        const v = Math.round((r() - 0.5) * 40);
        const px = tx * cell + (ry % 2) * cell * 0.5, py = ry * cell;
        x.fillStyle = `rgb(${206 + v},${144 + v * 0.72},${84 + v * 0.5})`;
        x.beginPath();
        x.arc(px + cell / 2, py + cell * 0.86, cell * 0.56, Math.PI, 0);
        x.fill();
        x.strokeStyle = 'rgba(60,36,14,.6)'; x.lineWidth = 2; x.stroke();
        x.fillStyle = 'rgba(255,232,186,.24)';
        x.beginPath();
        x.arc(px + cell * 0.38, py + cell * 0.72, cell * 0.3, Math.PI, 0);
        x.fill();
      }
    }
    speckle(x, S, 320, 0.05, 17);
    T.roof = srgbTex(c);
    T.bump.roof = bumpOf(c);
  }
  onStep && onStep();

  // ---------------------------------------------------------------- cut stone
  // dam, plinths, bridges, curbs. Bigger blocks and harder joints than the plaster:
  // this is the surface that carries the dam, so it needs the most shape.
  {
    const S = 512, c = cv(S), x = c.getContext('2d');
    const r = rnd(61);
    x.fillStyle = '#4e463a'; x.fillRect(0, 0, S, S);
    const rows = 8, rh = S / rows;
    for (let ry = 0; ry < rows; ry++) {
      const bw = 128 + (ry % 2) * 32;
      const off = (ry % 2) * -bw * 0.5;
      for (let bx = -1; bx * bw + off < S + bw; bx++) {
        const v = Math.round((r() - 0.5) * 38);
        const px = bx * bw + off, py = ry * rh;
        x.fillStyle = `rgb(${158 + v},${146 + v * 0.95},${124 + v * 0.86})`;
        x.fillRect(px + 2, py + 2, bw - 4, rh - 4);
        x.fillStyle = 'rgba(255,248,228,.28)';
        x.fillRect(px + 2, py + 2, bw - 4, 3.5);
        x.fillStyle = 'rgba(34,26,18,.30)';
        x.fillRect(px + 2, py + rh - 6, bw - 4, 4);
      }
      x.fillStyle = 'rgba(40,32,22,.45)';
      x.fillRect(0, ry * rh, S, 3);
    }
    speckle(x, S, 1600, 0.06, 63);
    // water staining and moss in the joints: the dam is wet stone, not clean stone
    const st = rnd(77);
    for (let i = 0; i < 12; i++) {
      const px = st() * S, w = 10 + st() * 40;
      const g = x.createLinearGradient(px, 0, px + w, 0);
      g.addColorStop(0, 'rgba(60,84,64,0)');
      g.addColorStop(0.5, 'rgba(62,88,66,.20)');
      g.addColorStop(1, 'rgba(60,84,64,0)');
      x.fillStyle = g;
      x.fillRect(px, st() * 160, w, 140 + st() * 240);
    }
    T.stone = srgbTex(c);
    T.bump.stone = bumpOf(c);
  }
  onStep && onStep();

  // ---------------------------------------------------------------- timber
  // vertical planks with dark separators: crates, balconies, door surrounds, poles.
  // these were sharing the plaster map, which is why every wooden prop read as stone.
  {
    const S = 256, c = cv(S), x = c.getContext('2d');
    const r = rnd(31);
    x.fillStyle = '#4a3018'; x.fillRect(0, 0, S, S);
    const N = 6, pw = S / N;
    for (let i = 0; i < N; i++) {
      const v = Math.round((r() - 0.5) * 34);
      const px = i * pw;
      x.fillStyle = `rgb(${152 + v},${112 + v * 0.78},${68 + v * 0.55})`;
      x.fillRect(px + 2, 0, pw - 4, S);
      // grain
      x.strokeStyle = 'rgba(58,36,16,.45)';
      for (let k = 0; k < 5; k++) {
        x.lineWidth = 1 + r() * 1.6;
        x.beginPath();
        const sx = px + 5 + r() * (pw - 12);
        x.moveTo(sx, 0);
        x.bezierCurveTo(sx + (r() - 0.5) * 14, S * 0.33, sx + (r() - 0.5) * 14, S * 0.66, sx + (r() - 0.5) * 10, S);
        x.stroke();
      }
      // knot
      if (r() < 0.4) {
        const kx = px + 8 + r() * (pw - 20), ky = 30 + r() * (S - 60);
        x.fillStyle = 'rgba(70,44,20,.55)';
        x.beginPath(); x.ellipse(kx, ky, 3.4, 5.4, 0, 0, 7); x.fill();
        x.strokeStyle = 'rgba(80,52,24,.4)'; x.lineWidth = 1.2;
        x.beginPath(); x.ellipse(kx, ky, 6.5, 9, 0, 0, 7); x.stroke();
      }
      // lit left edge, shadowed right edge
      x.fillStyle = 'rgba(255,238,206,.18)';
      x.fillRect(px + 2, 0, 3, S);
      x.fillStyle = 'rgba(28,18,8,.34)';
      x.fillRect(px + pw - 6, 0, 3, S);
    }
    speckle(x, S, 420, 0.05, 37);
    T.wood = srgbTex(c);
    T.bump.wood = bumpOf(c);
  }
  onStep && onStep();

  // ---------------------------------------------------------------- water
  // colour: deep teal with long highlight strokes. the bump stays a separate
  // grayscale ripple field, scrolled at a different rate for movement.
  {
    const S = 256, c = cv(S), x = c.getContext('2d');
    const r = rnd(311);
    const g0 = x.createLinearGradient(0, 0, S, S);
    g0.addColorStop(0, '#0e6f83');
    g0.addColorStop(0.5, '#1593a1');
    g0.addColorStop(1, '#0a5c72');
    x.fillStyle = g0; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 150; i++) {
      x.strokeStyle = `rgba(196,246,250,${0.08 + r() * 0.30})`;
      x.lineWidth = 1 + r() * 2.6;
      x.beginPath();
      const y = r() * S, sx = r() * -40;
      x.moveTo(sx, y);
      x.quadraticCurveTo(sx + 60, y + (r() - 0.5) * 8, sx + 90 + r() * 120, y + (r() - 0.5) * 6);
      x.stroke();
    }
    T.water = srgbTex(c);
    T.bump.water = bumpOf(c);
  }
  onStep && onStep();

  // --- grayscale ripple field (bump only)
  {
    const S = 256, c = cv(S), x = c.getContext('2d');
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
    T.waterBump = t;
  }
  onStep && onStep();

  // ---------------------------------------------------------------- market canopy
  {
    for (const [key, col] of [['canopyA', '#2f7f86'], ['canopyB', '#a8433a']]) {
      const S = 256, c = cv(S), x = c.getContext('2d');
      x.fillStyle = '#f0e6ca'; x.fillRect(0, 0, S, S);
      const bands = 6, bw = S / bands;
      for (let i = 0; i < bands; i++) {
        if (i % 2 === 0) continue;
        x.fillStyle = col;
        x.fillRect(i * bw, 0, bw, S);
        x.fillStyle = 'rgba(0,0,0,.16)';
        x.fillRect(i * bw, 0, 3, S);
      }
      const g = x.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0, 'rgba(255,255,255,0.26)');
      g.addColorStop(0.6, 'rgba(0,0,0,0.0)');
      g.addColorStop(1, 'rgba(0,0,0,0.34)');
      x.fillStyle = g; x.fillRect(0, 0, S, S);
      speckle(x, S, 260, 0.05, 6);
      T[key] = srgbTex(c);
    }
  }
  onStep && onStep();

  // --- falling water: vertical streaks
  {
    const S = 256, c = cv(S), x = c.getContext('2d');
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
    T.fall = srgbTex(c);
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
