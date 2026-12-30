// HUD wiring: read state, write DOM. No layout work here.
import { CONFIG } from './config.js';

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
    };
    this.lastFeed = 0;
    this.alertTimer = 0;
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
