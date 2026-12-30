// HUD wiring: read state, write DOM. No layout work here.
import { CONFIG } from './config.js';

// how strong the red pulse on a hit is, 0 to 1. this is a feel value: it is the one
// number to change if a hit does not read on a phone. it decays to nothing in about
// 0.2 s and is capped together with the standing low-health weight (see update).
const FLASH_PEAK = 0.40;

export class HUD {
  constructor() {
    const $ = (s) => document.querySelector(s);
    this.el = {
      hud: $('#hud'), us: $('#hud-us'), them: $('#hud-them'),
      nodeState: $('#node-state'), nodePct: $('#node-pct'),
      fillUs: $('#node-fill-us'), fillThem: $('#node-fill-them'),
      usCount: $('#node-us-count'), themCount: $('#node-them-count'),
      hp: $('#hp-fill'), hpNum: $('#hp-num'), hpWrap: document.querySelector('.hp'),
      fuel: $('#fuel-fill'), ammo: $('#ammo-num'),
      wname: $('#weapon-name'), reserve: $('#ammo-res'),
      cross: $('#crosshair'), hit: $('#hitmarker'), feed: $('#feed'), alert: $('#alert'),
      respawn: $('#respawn'),
      ab: {
        line: $('#ab-line'), brake: $('#ab-brake'), slide: $('#ab-slide'),
        kick: $('#ab-kick'), burst: $('#ab-burst'),
      },
      end: $('#end'), endTitle: $('#end-title'), endSub: $('#end-sub'), endStats: $('#end-stats'),
      vig: $('#vignette'), map: $('#minimap'),
    };
    this.lastFeed = 0;
    this.alertTimer = 0;
    this.mapT = 0;
    this.lastHp = null;
    this.dmgFlash = 0;
  }

  // radar: the player sits at the centre, north is up, range is 46 m. Bots are dots
  // in team colour, the node is a ring, the player is an arrow. Redrawn at about
  // 12 Hz, which is smooth enough for a radar and cheap on a phone.
  drawMap(match, player, dt) {
    const c = this.el.map;
    if (!c) return;
    this.mapT += dt;
    if (this.mapT < 0.08) return;
    this.mapT = 0;
    const x = c.getContext('2d');
    const S = c.width, R = S / 2, RANGE = 46;
    x.clearRect(0, 0, S, S);
    x.save();
    x.beginPath(); x.arc(R, R, R - 2, 0, Math.PI * 2); x.clip();
    x.strokeStyle = 'rgba(255,226,186,.30)'; x.lineWidth = 2.5;
    for (const f of [0.46, 0.8]) {
      x.beginPath(); x.arc(R, R, R * f, 0, Math.PI * 2); x.stroke();
    }
    const px = player.pos.x, pz = player.pos.z;
    const sx = (wx) => R + (wx - px) / RANGE * R;
    const sz = (wz) => R + (wz - pz) / RANGE * R;
    // the node
    const nx = sx(0), nz = sz(0);
    if (Math.hypot(nx - R, nz - R) < R + 10) {
      x.strokeStyle = match.owner === 'us' ? 'rgba(63,240,216,.9)'
        : match.owner === 'them' ? 'rgba(255,90,60,.9)' : 'rgba(255,214,160,.75)';
      x.lineWidth = 4;
      x.beginPath(); x.arc(nx, nz, 5.6 / RANGE * R, 0, Math.PI * 2); x.stroke();
    }
    for (const b of match.bots) {
      if (!b.alive) continue;
      const bx = sx(b.pos.x), bz = sz(b.pos.z);
      if (Math.hypot(bx - R, bz - R) > R - 7) continue;
      x.fillStyle = b.team === 'us' ? '#3ff0d8' : '#ff5a3c';
      x.beginPath(); x.arc(bx, bz, 8.5, 0, Math.PI * 2); x.fill();
    }
    x.restore();
    // the player, always dead centre, pointing where he is looking
    x.save();
    x.translate(R, R); x.rotate(-player.yaw);
    x.fillStyle = '#fff6e2';
    x.beginPath(); x.moveTo(0, -16); x.lineTo(11, 13); x.lineTo(0, 6); x.lineTo(-11, 13);
    x.closePath(); x.fill();
    x.restore();
  }

  show() { this.el.hud.classList.remove('hidden'); }
  hide() { this.el.hud.classList.add('hidden'); }

  update(match, player, weapon, dt) {
    const e = this.el;
    e.us.textContent = match.owner === 'us' ? Math.round(match.pct) : (match.owner === 'them' ? 0 : Math.round(match.pct * 0));
    e.them.textContent = match.owner === 'them' ? Math.round(match.pct) : 0;

    const pct = Math.round(match.pct);
    e.nodePct.textContent = pct + '%';
    // the centre label always names the node. it used to read "THEY HOLD" when
    // the enemy owned it, which sat next to the right-hand "THEY HOLD" score tag
    // and read to a player as a duplicated, contradictory top bar.
    if (match.contested) e.nodeState.textContent = 'NODE 09 · CONTESTED';
    else if (match.owner === 'us') e.nodeState.textContent = 'NODE 09 · YOURS';
    else if (match.owner === 'them') e.nodeState.textContent = 'NODE 09 · ENEMY';
    else e.nodeState.textContent = 'NODE 09 · NEUTRAL';

    e.fillUs.style.width = (match.owner === 'us' ? pct : match.owner === 'them' ? Math.max(0, 100 - pct) : 0) + '%';
    e.fillThem.style.width = (match.owner === 'them' ? pct : 0) + '%';
    e.usCount.textContent = match.usOnNode;
    e.themCount.textContent = match.themOnNode;

    const hp = Math.max(0, Math.round(player.health));
    e.hp.style.width = hp + '%';
    e.hpNum.textContent = hp;
    e.hpWrap.classList.toggle('low', hp <= 35);
    e.fuel.style.width = (player.fuel / CONFIG.jetFuel * 100) + '%';
    e.ammo.textContent = weapon.reloading > 0 ? '··' : weapon.ammo;
    if (e.wname) e.wname.textContent = weapon.S.name;
    if (e.reserve) e.reserve.textContent = weapon.reserve;

    // damage vignette: permanent weight as health falls, plus a flash on a hit
    const hurt = 1 - hp / 100;
    if (this.lastHp !== null && hp < this.lastHp) {
      // a burst of fire must not strobe the screen: cap the flash low and let the
      // decay do the work. gone in about 0.2 s.
      this.dmgFlash = Math.min(FLASH_PEAK, this.dmgFlash + (this.lastHp - hp) / 60);
    }
    this.lastHp = hp;
    this.dmgFlash = Math.max(0, this.dmgFlash - dt * 2.0);
    // the standing weight and the flash never stack past what the standing weight
    // alone is at 30 HP: at low health the picture must not disappear
    const standing = Math.pow(hurt, 1.15) * 0.78;
    if (e.vig) e.vig.style.opacity = Math.min(0.52, standing + this.dmgFlash).toFixed(3);

    this.drawMap(match, player, dt);

    e.cross.classList.toggle('ads', player.adsAmt > 0.5);
    e.cross.classList.toggle('bloom', (player.recoil || 0) > 0.35);
    const cds = player.cd;
    const setAb = (node, ready, cdFrac, on) => {
      node.classList.toggle('ready', ready);
      node.classList.toggle('on', !!on);
      node.querySelector('.cd').style.width = (cdFrac * 100) + '%';
    };
    setAb(e.ab.line, cds.line <= 0, Math.max(0, cds.line / CONFIG.lineCooldown), !!player.line);
    setAb(e.ab.brake, cds.brake <= 0, Math.max(0, cds.brake / CONFIG.brakeCooldown), player.brakeT > 0);
    setAb(e.ab.slide, cds.slide <= 0, Math.max(0, cds.slide / CONFIG.slideCooldown), player.slideT > 0);
    setAb(e.ab.kick, cds.kick <= 0, Math.max(0, cds.kick / CONFIG.kickCooldown), false);
    setAb(e.ab.burst, cds.burst <= 0, Math.max(0, cds.burst / CONFIG.burstCooldown), false);

    // respawn countdown
    if (!player.alive) {
      e.respawn.textContent = 'REDEPLOYING IN ' + Math.max(0, player.respawnTimer).toFixed(1);
    } else e.respawn.textContent = '';

    // feed
    while (match.feedEvents.length) {
      const f = match.feedEvents.shift();
      const d = document.createElement('div');
      d.className = f.team;
      d.textContent = f.text;
      e.feed.appendChild(d);
      setTimeout(() => d.remove(), 4200);
    }

    if (this.alertTimer > 0) {
      this.alertTimer -= dt;
      if (this.alertTimer <= 0) e.alert.classList.remove('on');
    }
  }

  alert(text, time = 1.6) {
    this.el.alert.textContent = text;
    this.el.alert.classList.add('on');
    this.alertTimer = time;
  }

  hit(killed, headshot) {
    const h = this.el.hit;
    h.classList.add('on');
    h.classList.toggle('kill', !!killed);
    h.textContent = killed ? '☠' : headshot ? '◎' : '✕';
    clearTimeout(this._ht);
    this._ht = setTimeout(() => h.classList.remove('on'), killed ? 220 : 90);
  }

  end(win, match) {
    const e = this.el;
    e.end.classList.remove('hidden');
    e.endTitle.textContent = win ? 'NODE SECURED' : 'NODE LOST';
    e.endTitle.classList.toggle('lose', !win);
    e.endSub.textContent = win ? 'your crew held node 09' : 'their crew took node 09';
    e.endStats.innerHTML = '';
    const rows = [
      ['kills', match.stats.kills], ['deaths', match.stats.deaths],
      ['damage', match.stats.damage], ['time', Math.floor(match.time) + 's'],
    ];
    for (const [k, v] of rows) {
      const a = document.createElement('span'); a.textContent = k;
      const b = document.createElement('span'); b.textContent = v;
      e.endStats.append(a, b);
    }
  }

  hideEnd() { this.el.end.classList.add('hidden'); }
}
