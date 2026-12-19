# Aurora Ring Courier

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/chuen4802-rgb/aurora-ring-courier-367/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/chuen4802-rgb/aurora-ring-courier-367/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A golden-hour 3D flight game in the browser: thread glowing courier rings over a
dusk-lit coast, drop medical supplies to the lighthouse, and bring the little
cream-and-teal prop plane home down the lit runway as the aurora fades in.

Everything is hand-written — a WebGL1 renderer with flat-shaded low-poly
geometry, procedural value-noise terrain (western sea, lighthouse town, pine
forest, northern mountain wall, a carved canyon), a flight model with lift,
stall, drag, coordinated turns, wind shear, fuel and airframe damage, and a
fully synthesised WebAudio soundscape. No libraries, no network requests, no
asset files.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or open `game/index.html` through any static file server. A desktop browser
with WebGL is all you need.

To produce the make.fun submission output (`game/`, `screenshots/`,
`dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Missions

- **Ring Run** — twelve courier rings from the coast to the mountain wall and
  home, against the clock, then land.
- **Cargo Drop** — thread three guide rings and drop the supply crate into the
  glowing zone beside the lighthouse; accuracy is graded.
- **Dusk Landing** — you start on final approach in the last of the light.
  Follow the glide-slope and localiser diamonds, grease it on, and stop.
- **Canyon Courier** — eight low rings through the canyon on half a tank.
  Throttle discipline is survival.
- **Free Flight** — no contract, no clock. Chase the aurora.

Every contract ends with a debrief: grade S–D from time, fuel, airframe
condition and touchdown quality.

## Controls

| Input | Action |
|---|---|
| `W` / `S` | Throttle up / down |
| `↑` / `↓` | Pitch (pull to climb) |
| `←` / `→` | Roll |
| `A` / `D` | Rudder / nose-wheel steering |
| Mouse (hold) | Steer pitch and roll |
| `F` | Flaps (up / takeoff / full) |
| `G` | Landing gear |
| `B` | Brakes |
| `Space` | Drop cargo |
| `C` | Camera: chase / cockpit / orbit |
| `M` | Mute |
| `P` / `Esc` | Pause |
| `R` | Restart mission |

Mind the stall horn: slow, steep and banked is how wings drop. Gear and flaps
cost drag and have overspeed limits, the canyon eats fuel, and a hard arrival
bends the airframe — the hull bar remembers.

## Screenshots

Deterministic scenes are built in for capture:
`?shot=cover&seed=7`, `?shot=cockpit&seed=7`, `?shot=mission&seed=7`,
`?shot=landing&seed=7` (see `shots.json`).

## Source layout

`game/src/` is split by responsibility: `terrain.js` (world + heightfield),
`sky.js`, `aircraft.js`, `rings.js`, `flight-model.js`, `missions.js`,
`hud.js` (tapes, compass, attitude, cockpit panel, minimap), `audio.js`,
`input.js`, `renderer.js`, `geometry.js`, `math.js`, `main.js`.

MIT licensed — see `LICENSE`.
