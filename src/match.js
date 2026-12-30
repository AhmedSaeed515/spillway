// The match: 3 v 3, one node, first crew to 100%.
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG, PALETTE } from './config.js';
import { Bot } from './bots.js';

export class Match {
  constructor(scene, level, player, fx) {
    this.scene = scene;
    this.level = level;
    this.player = player;
    this.fx = fx;
    this.nodeCenter = new THREE.Vector3(0, 0, 0);
    this.owner = null;
    this.pct = 0;
    this.contested = false;
    this.usOnNode = 0;
    this.themOnNode = 0;
    this.time = 0;
    this.over = false;
    this.winner = null;
    this.feedEvents = [];
    this.stats = { kills: 0, deaths: 0, damage: 0 };
    this.bots = [];
    this.spawns = {
      us: [new THREE.Vector3(-6, 0, 26), new THREE.Vector3(0, 0, 30), new THREE.Vector3(6, 0, 26)],
      them: [new THREE.Vector3(-6, 0, -28), new THREE.Vector3(0, 0, -32), new THREE.Vector3(6, 0, -28)],
    };
    this.buildTeam();
  }

  buildTeam() {
    this.player.pos.copy(this.spawns.us[1]);
    this.player.spawn.copy(this.spawns.us[1]);
    this.player.yaw = 0;   // face the node
    for (let i = 0; i < CONFIG.teamSize - 1; i++) {
      const b = new Bot(this.scene, 'us', i, 0.62);
      b.pos.copy(this.spawns.us[i === 0 ? 0 : 2]);
      b.homeSpawn = this.spawns.us[i === 0 ? 0 : 2].clone();
      this.bots.push(b);
    }
    for (let i = 0; i < CONFIG.teamSize; i++) {
      const b = new Bot(this.scene, 'them', i, 0.55 + i * 0.06);
      b.pos.copy(this.spawns.them[i]);
      b.homeSpawn = this.spawns.them[i].clone();
      this.bots.push(b);
    }
    this.actors = [this.player, ...this.bots];
  }

  get usTeam() { return this.actors.filter(a => a.team === 'us'); }
  get themTeam() { return this.actors.filter(a => a.team === 'them'); }

  update(dt, now) {
    if (this.over) return;
    this.time += dt;
    const r2 = CONFIG.nodeRadius * CONFIG.nodeRadius;
    let us = 0, them = 0;
    for (const a of this.actors) {
      if (!a.alive) continue;
      const dx = a.pos.x - this.nodeCenter.x, dz = a.pos.z - this.nodeCenter.z;
      if (dx * dx + dz * dz <= r2) {
        if (a.team === 'us') us++; else them++;
      }
    }
    this.usOnNode = us; this.themOnNode = them;
    this.contested = us > 0 && them > 0;

    const rate = CONFIG.captureRate;
    if (this.contested) {
      // stalemate: bar holds, slowly bleeds toward neutral
      this.pct = Math.max(0, this.pct - dt * 0.25);
    } else if (us > 0) {
      if (this.owner === 'them') {
        this.pct -= dt * rate * (1 + (us - 1) * CONFIG.captureRatePerExtra) * 1.6;
        if (this.pct <= 0) { this.pct = 0; this.owner = 'us'; this.pushFeed('us', 'captured the node'); }
      } else {
        this.owner = 'us';
        this.pct = Math.min(100, this.pct + dt * rate * (1 + (us - 1) * CONFIG.captureRatePerExtra));
      }
    } else if (them > 0) {
      if (this.owner === 'us') {
        this.pct -= dt * rate * (1 + (them - 1) * CONFIG.captureRatePerExtra) * 1.6;
        if (this.pct <= 0) { this.pct = 0; this.owner = 'them'; this.pushFeed('them', 'captured the node'); }
      } else {
        this.owner = 'them';
        this.pct = Math.min(100, this.pct + dt * rate * (1 + (them - 1) * CONFIG.captureRatePerExtra));
      }
    } else {
      this.pct = Math.max(0, this.pct - dt * 0.6);
    }

    if (this.pct >= 100) {
      this.over = true;
      this.winner = this.owner;
      this.pct = 100;
    }

    // respawns
    for (const a of this.actors) {
      if (!a.alive) {
        a.respawnTimer -= dt;
        if (a.respawnTimer <= 0) this.respawn(a);
      }
    }

    this.stats.kills = this.player.kills;
    this.stats.deaths = this.player.deaths;
    this.stats.damage = Math.round(this.player.damageDealt);
  }

  respawn(a) {
    const list = a.team === 'us' ? this.spawns.us : this.spawns.them;
    const p = list[Math.floor(Math.random() * list.length)];
    a.pos.copy(p);
    a.pos.x += (Math.random() - 0.5) * 3;
    a.pos.z += (Math.random() - 0.5) * 3;
    a.vel.set(0, 0, 0);
    a.health = CONFIG.maxHealth;
    a.alive = true;
    a.lastHurt = -99;
    if (a === this.player) {
      a.fuel = CONFIG.jetFuel;
      a.line = null;
      if (a.lineMesh) a.lineMesh.visible = false;
    }
  }

  pushFeed(team, text, killer, victim) {
    this.feedEvents.push({ team, text, killer, victim, t: 0 });
    if (this.feedEvents.length > 5) this.feedEvents.shift();
  }

  reset() {
    this.owner = null; this.pct = 0; this.over = false; this.winner = null;
    this.time = 0; this.feedEvents.length = 0;
    this.player.kills = 0; this.player.deaths = 0; this.player.damageDealt = 0;
    for (const b of this.bots) { b.kills = 0; b.deaths = 0; b.health = CONFIG.maxHealth; b.alive = true; }
    this.respawn(this.player);
    for (const b of this.bots) this.respawn(b);
  }
}
