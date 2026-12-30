# SPILLWAY — 3 v 3 node arena, in the browser

A first-person arena shooter you play in a browser tab on a phone or a laptop. Two crews of three
fight over one capture node in an old town behind a dam. You are one of them; the other five are bots.

No build step, no server, no physics engine: plain ES modules and three.js.

## Play

Open the site on your phone or desktop, press **DEPLOY**.

## Controls

| Desktop | Touch | What it does |
| --- | --- | --- |
| WASD | left stick | move |
| mouse | drag right side | look |
| left click | FIRE | shoot |
| right click | AIM | tighten spread |
| SPACE (hold) | JETS | wing jets — climb and stay up while fuel lasts |
| E | LINE | mag-line: hook a wall or an enemy, swing, get pulled in |
| SHIFT | BRAKE | vector brake: stop dead in the air, then dash in any direction |
| C | SLIDE | slide |
| F | KICK | kick |
| X | BURST | spillway burst: radial shove |
| R | RELOAD | reload |

## Rules

Stand on Node 09 to take it. It fills at 1% per second (faster with more crew on it). Both crews on the
node contest it and the bar holds. First crew to 100% wins. Die and you redeploy in 4.5 s.

## Layout

```
index.html          shell, loading screen, HUD, touch controls
style.css           all UI
src/config.js       the project name and every tuning number — rename the game here
src/main.js         boot, staged loading, menu, loop
src/level.js        the town, the dam, the node: procedural, merged into a few draw calls
src/actor.js        shared body: AABB collision, health, respawn
src/player.js       your movement and abilities
src/weapon.js       viewmodel and hitscan
src/bots.js         bot brains and bodies
src/match.js        node capture, teams, respawns, win state
src/effects.js      pooled particles and tracers
src/textures.js     textures generated on the device (zero payload)
src/audio.js        procedural sound (zero files)
src/hud.js          HUD wiring
vendor/three.module.min.js
```

## Notes

- Everything is procedural: the town is code, the textures are canvas, the sound is oscillators.
  The download is the engine plus ~100 KB of game code.
- Mobile: shadows off, pixel ratio capped, touch controls first-class.
- MIT.
