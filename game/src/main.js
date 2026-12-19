// Aurora Ring Courier — main loop and game direction.
// Wires the flight model, missions, HUD, audio and WebGL world together,
// runs the menu / pause / debrief screens, and provides deterministic
// screenshot scenes via ?shot=cover|cockpit|mission|landing&seed=N.
import { Renderer } from './renderer.js';
import { buildWorld, heightAt, RUNWAY, WATER_LEVEL } from './terrain.js';
import { buildSky } from './sky.js';
import { buildAircraft, buildCargoCrate } from './aircraft.js';
import { buildRingMeshes, buildBeaconMesh, buildTargetDiscMesh, RING_RADIUS } from './rings.js';
import { createFlightState, stepFlight, GEAR_HEIGHT } from './flight-model.js';
import { MISSIONS, missionById, freshRings } from './missions.js';
import { PilotInput } from './input.js';
import { FlightAudio } from './audio.js';
import { drawHud } from './hud.js';
import {
  attitudeBasis, clamp, composeMatrix, formatClock, identityMatrix, lerp,
  lookAtMatrix, multiplyMatrices, projectToScreen, vec3, wrapAngle,
} from './math.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const hudContext = hudCanvas.getContext('2d');
const menuScreen = document.getElementById('menu');
const pauseScreen = document.getElementById('pause');
const debriefScreen = document.getElementById('debrief');
const toastElement = document.getElementById('toast');
const damageFlash = document.getElementById('damageFlash');

const renderer = new Renderer(glCanvas);
const gl = renderer.gl;
const world = buildWorld(gl);
const sky = buildSky(gl);
const aircraft = buildAircraft(gl);
const ringMeshes = buildRingMeshes(gl);
const beaconMesh = buildBeaconMesh(gl);
const targetDiscMesh = buildTargetDiscMesh(gl);
const cargoMesh = buildCargoCrate(gl);
const input = new PilotInput(glCanvas);
const audio = new FlightAudio();

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const shotSeed = Number(params.get('seed') ?? 7);

const game = {
  screen: 'menu', // menu | flying | paused | debrief
  mission: MISSIONS[0],
  state: createFlightState(),
  rings: freshRings(MISSIONS[0]),
  cameraMode: 'chase', // chase | cockpit | orbit
  elapsed: 0,
  combo: 0,
  cargo: null, // { position, velocity, landed, score }
  cargoDropped: false,
  landedCleanly: false,
  endTimer: null,
  toastTimer: 0,
  warningBeepTimer: 0,
  cameraPosition: [120, 90, 760],
  cameraTarget: [0, 40, 0],
  time: 0,
};

function showToast(message, seconds = 2.2) {
  toastElement.textContent = message;
  toastElement.classList.add('show');
  game.toastTimer = seconds;
}

function flashDamage() {
  damageFlash.style.transition = 'none';
  damageFlash.style.opacity = '1';
  requestAnimationFrame(() => {
    damageFlash.style.transition = 'opacity 0.7s';
    damageFlash.style.opacity = '0';
  });
}

// --- mission flow -------------------------------------------------------------
function startMission(missionId) {
  const mission = missionById(missionId);
  game.mission = mission;
  game.rings = freshRings(mission);
  game.state = createFlightState({ ...mission.spawn, fuel: mission.fuel });
  game.elapsed = 0;
  game.combo = 0;
  game.cargo = null;
  game.cargoDropped = false;
  game.landedCleanly = false;
  game.endTimer = null;
  game.cameraMode = 'chase';
  game.screen = 'flying';
  menuScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  debriefScreen.classList.add('hidden');
  snapCameraBehindAircraft();
  showToast(mission.title.toUpperCase(), 2.4);
  audio.unlock();
  audio.menuArpeggio();
}

function currentObjective() {
  const { mission, rings, state } = game;
  const nextRing = rings.find((ring) => !ring.cleared);
  if (nextRing) {
    const index = rings.indexOf(nextRing) + 1;
    return {
      kind: 'ring',
      ring: nextRing,
      position: nextRing.position,
      label: `RING ${index}/${rings.length}`,
      text: `Fly through ring ${index} of ${rings.length}`,
    };
  }
  if (mission.kind === 'cargo' && !game.cargoDropped) {
    return {
      kind: 'drop',
      position: mission.dropZone.position,
      label: 'DROP ZONE',
      text: 'Press SPACE over the glowing zone to drop the supplies',
    };
  }
  if (mission.finish === 'land' && !(state.onGround && state.speed < 3 && game.landedCleanly)) {
    return {
      kind: 'land',
      position: [RUNWAY.x, RUNWAY.elevation + 6, 320],
      label: 'RUNWAY 36',
      text: state.onGround && game.landedCleanly
        ? 'Roll out and stop on the runway'
        : 'Land on runway 36 and roll to a stop',
    };
  }
  if (mission.kind === 'free') {
    return { kind: 'free', position: null, label: '', text: 'Free flight — the coast is yours' };
  }
  return { kind: 'done', position: null, label: '', text: 'Contract complete' };
}

function gradeMission() {
  const { mission, state, elapsed } = game;
  let score = 100;
  if (mission.parTime > 0) score -= clamp((elapsed - mission.parTime) / mission.parTime, -0.25, 1) * 34;
  score -= state.damage * 0.55;
  score -= (100 - state.fuel) * 0.06;
  if (game.cargo?.landed) score += game.cargo.score * 0.22 - 8;
  if (state.touchdown?.grade === 'greased') score += 9;
  if (state.touchdown?.grade === 'hard') score -= 14;
  if (state.crashed) score = Math.min(score, 18);
  const grade = score >= 92 ? 'S' : score >= 78 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : 'D';
  return { score: Math.round(clamp(score, 0, 118)), grade };
}

function finishMission(reason) {
  if (game.screen !== 'flying') return;
  game.screen = 'debrief';
  const { grade, score } = gradeMission();
  const crashed = game.state.crashed;
  document.getElementById('debriefEyebrow').textContent =
    crashed ? 'Aircraft lost' : `${game.mission.title} complete`;
  document.getElementById('debriefGrade').textContent = crashed ? '✕' : grade;
  document.getElementById('debriefTitle').textContent = crashed
    ? 'The aurora keeps this one'
    : { S: 'Courier legend', A: 'Beautifully flown', B: 'Delivered, mostly gracefully',
        C: 'Delivered, eventually', D: 'The parcel survived. Barely.' }[grade];
  document.getElementById('debriefText').textContent = reason;
  const rows = [
    ['Time', formatClock(game.elapsed)],
    ['Score', String(score)],
    ['Rings', `${game.rings.filter((r) => r.cleared).length}/${game.rings.length}`],
    ['Fuel left', `${Math.round(game.state.fuel)}%`],
    ['Airframe', `${Math.round(100 - game.state.damage)}%`],
    ['Touchdown', game.state.touchdown ? game.state.touchdown.grade : '—'],
  ];
  if (game.cargo?.landed) rows.push(['Drop accuracy', `${Math.round(game.cargo.score)}%`]);
  document.getElementById('debriefStats').innerHTML =
    rows.map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join('');
  debriefScreen.classList.remove('hidden');
  if (crashed) audio.crashBoom(); else audio.missionFanfare();
}

function handleFlightEvents(events) {
  for (const event of events) {
    if (event.type === 'damage') flashDamage();
    if (event.type === 'touchdown') {
      audio.touchdownThump(event.grade === 'hard' || event.grade === 'crash');
      if (event.onRunway && event.grade !== 'crash') {
        game.landedCleanly = true;
        showToast(event.grade === 'greased' ? 'GREASED IT ✦' : `Touchdown — ${event.grade}`, 2.6);
      } else if (event.grade !== 'crash') {
        showToast('Off-field landing', 2.4);
      }
    }
    if (event.type === 'belly-landing') showToast('BELLY LANDING!', 2.6);
    if (event.type === 'crash' && game.endTimer === null) {
      game.endTimer = 1.5;
      showToast('MAYDAY — MAYDAY', 3);
    }
  }
}

function updateObjectives(dt) {
  const objective = currentObjective();
  const { state } = game;
  if (objective.kind === 'ring' && !state.onGround) {
    const distance = vec3.distance(state.position, objective.position);
    if (distance < RING_RADIUS + 7) {
      objective.ring.cleared = true;
      game.combo += 1;
      audio.ringChime(game.combo);
      const remaining = game.rings.filter((ring) => !ring.cleared).length;
      showToast(remaining === 0 ? 'ALL RINGS CLEAR ✦' : `RING CLEAR · ${remaining} TO GO`, 1.8);
      if (remaining === 0 && game.mission.finish === 'none' && game.mission.kind !== 'free') {
        game.endTimer = 1.2;
      }
    }
  }
  if (game.cargo && !game.cargo.landed) {
    const cargo = game.cargo;
    cargo.velocity[1] = Math.max(cargo.velocity[1] - 9.8 * dt, -7.5); // parachute
    cargo.velocity[0] *= 1 - dt * 0.7;
    cargo.velocity[2] *= 1 - dt * 0.7;
    cargo.position = vec3.add(cargo.position, vec3.scale(cargo.velocity, dt));
    const ground = Math.max(heightAt(cargo.position[0], cargo.position[2]), WATER_LEVEL);
    if (cargo.position[1] <= ground + 1) {
      cargo.position[1] = ground + 1;
      cargo.landed = true;
      const zone = game.mission.dropZone;
      const miss = Math.hypot(cargo.position[0] - zone.position[0], cargo.position[2] - zone.position[2]);
      cargo.score = clamp(100 - (miss / zone.radius) * 85, 0, 100);
      showToast(miss <= zone.radius ? `SUPPLIES DELIVERED · ${Math.round(cargo.score)}%` : 'Crate down — off target', 3);
      audio.ringChime(4);
    }
  }
  if (objective.kind === 'land' && state.onGround && state.speed < 3 && game.landedCleanly
      && Math.abs(state.position[0] - RUNWAY.x) < 60 && Math.abs(state.position[2]) < 620) {
    finishMission('Wheels on the runway, parcel delivered, aurora overhead. '
      + 'The courier service thanks you.');
  }
  if (game.endTimer !== null) {
    game.endTimer -= dt;
    if (game.endTimer <= 0) {
      game.endTimer = null;
      finishMission(game.state.crashed
        ? `${game.state.crashReason}. The rescue boat is already on its way.`
        : 'Every ring threaded with the canyon walls applauding. Superb flying.');
    }
  }
}

function dropCargo() {
  if (game.mission.kind !== 'cargo' || game.cargoDropped || game.state.onGround) return;
  const basis = attitudeBasis(game.state.yaw, game.state.pitch, -game.state.roll);
  game.cargoDropped = true;
  game.cargo = {
    position: vec3.add(game.state.position, vec3.scale(basis.up, -3)),
    velocity: vec3.scale(basis.forward, game.state.speed * 0.92),
    landed: false,
    score: 0,
  };
  audio.cargoRelease();
  showToast('CARGO AWAY', 1.8);
}

// --- camera -------------------------------------------------------------------
function aircraftBasis() {
  return attitudeBasis(game.state.yaw, game.state.pitch, -game.state.roll);
}

function snapCameraBehindAircraft() {
  const basis = aircraftBasis();
  game.cameraPosition = vec3.add(game.state.position,
    vec3.add(vec3.scale(basis.back, 36), [0, 11, 0]));
  game.cameraTarget = vec3.add(game.state.position, vec3.scale(basis.forward, 70));
}

function updateCamera(dt) {
  const { state } = game;
  const basis = aircraftBasis();
  let desiredEye;
  let desiredTarget;
  if (game.screen === 'menu') {
    const t = game.time * 0.07;
    desiredEye = [Math.sin(t) * 330, 92 + Math.sin(game.time * 0.13) * 26, 430 + Math.cos(t) * 330];
    desiredTarget = [0, 26, 120];
  } else if (game.cameraMode === 'cockpit') {
    desiredEye = vec3.add(state.position,
      vec3.add(vec3.scale(basis.up, 1.95), vec3.scale(basis.forward, -1.5)));
    desiredTarget = vec3.add(desiredEye,
      vec3.add(vec3.scale(basis.forward, 120), vec3.scale(basis.up, -3.2)));
    game.cameraPosition = desiredEye;
    game.cameraTarget = desiredTarget;
    return;
  } else if (game.cameraMode === 'orbit') {
    const t = game.time * 0.22;
    desiredEye = vec3.add(state.position, [Math.sin(t) * 58, 17, Math.cos(t) * 58]);
    desiredTarget = state.position;
  } else {
    // Chase: close behind and just above, lagging gently so the pilot
    // never fights it and the aircraft fills the lower frame.
    const back = vec3.scale(basis.back, 25);
    const lift = vec3.scale([0, 1, 0], 6.2 + state.speed * 0.02);
    desiredEye = vec3.add(state.position, vec3.add(back, lift));
    desiredTarget = vec3.add(state.position,
      vec3.add(vec3.scale(basis.forward, 78), [0, 2.5, 0]));
  }
  const blend = clamp(dt * (game.screen === 'menu' ? 1.4 : 3.4), 0, 1);
  game.cameraPosition = vec3.lerp(game.cameraPosition, desiredEye, blend);
  game.cameraTarget = vec3.lerp(game.cameraTarget, desiredTarget, clamp(dt * 5, 0, 1));
  // Never let the camera sink into a hillside.
  const floor = heightAt(game.cameraPosition[0], game.cameraPosition[2]) + 3;
  if (game.cameraPosition[1] < floor) game.cameraPosition[1] = floor;
}

// --- rendering ------------------------------------------------------------------
function aircraftMatrix() {
  const s = game.state;
  const buffetShake = s.buffet * 0.012;
  const shake = Math.sin(game.time * 47) * buffetShake;
  return composeMatrix(s.position, s.yaw, s.pitch + shake, -s.roll + shake * 0.7);
}

function renderScene() {
  const { state } = game;
  const basis = aircraftBasis();
  const up = game.cameraMode === 'cockpit' && game.screen !== 'menu' ? basis.up : [0, 1, 0];
  const view = lookAtMatrix(game.cameraPosition, game.cameraTarget, up);
  const viewProjection = renderer.beginFrame(view, game.cameraPosition, game.time);

  // Sky follows the camera so the dome never gets closer.
  const skyMatrix = composeMatrix(
    [game.cameraPosition[0], 0, game.cameraPosition[2]], 0, 0, 0);
  renderer.drawMesh(sky.dome, skyMatrix, { fogScale: 0 });
  renderer.drawMesh(sky.aurora, skyMatrix, { transparent: true, fogScale: 0 });
  renderer.drawMesh(world.terrain, identityMatrix());
  renderer.drawMesh(world.details, identityMatrix());
  renderer.drawMesh(world.water, identityMatrix(), { transparent: true });
  renderer.drawMesh(sky.clouds, identityMatrix(), { transparent: true, fogScale: 0.35 });

  // Rings: next pulses, upcoming gold, cleared dim.
  const objective = game.screen === 'menu' ? null : currentObjective();
  for (const ring of game.rings) {
    const isNext = objective?.ring === ring;
    const mesh = ring.cleared ? ringMeshes.cleared : isNext ? ringMeshes.next : ringMeshes.upcoming;
    const scale = isNext ? 1 + Math.sin(game.time * 3.6) * 0.035 : 1;
    renderer.drawMesh(mesh, composeMatrix(ring.position, ring.yaw, 0, 0, scale),
      { transparent: ring.cleared });
  }
  if (objective?.kind === 'drop') {
    const zone = game.mission.dropZone;
    renderer.drawMesh(targetDiscMesh, composeMatrix(
      [zone.position[0], heightAt(zone.position[0], zone.position[2]) + 1, zone.position[2]], 0, 0, 0));
    renderer.drawMesh(beaconMesh, composeMatrix(zone.position, 0, 0, 0), { transparent: true });
  }
  if (objective?.kind === 'land' && !state.onGround) {
    renderer.drawMesh(beaconMesh, composeMatrix([RUNWAY.x, RUNWAY.elevation, 500], 0, 0, 0),
      { transparent: true });
  }
  if (game.cargo) {
    renderer.drawMesh(cargoMesh, composeMatrix(game.cargo.position,
      game.time * 0.4, Math.sin(game.time * 1.3) * 0.12, Math.cos(game.time * 1.1) * 0.12));
  }

  // The aircraft herself, propeller spinning, gear travelling. From the
  // pilot's seat the HUD instrument panel is the cockpit, so the airframe
  // (canopy frame, nose, prop) is not drawn over the view.
  const plane = aircraftMatrix();
  if (game.cameraMode === 'cockpit' && game.screen !== 'menu') return { viewProjection, objective };
  renderer.drawMesh(aircraft.body, plane);
  if (state.gearTransit > 0.03) {
    const gearOffset = composeMatrix([0, -(1 - state.gearTransit) * 1.7, 0], 0, 0, 0);
    renderer.drawMesh(aircraft.gear, multiplyMatrices(plane, gearOffset));
  }
  const propMatrix = multiplyMatrices(plane,
    composeMatrix([0, 0.1, -5.78], 0, 0, state.propAngle));
  // From the pilot's seat the blades are a blur disc, not two black bars.
  if (game.cameraMode !== 'cockpit') renderer.drawMesh(aircraft.propeller, propMatrix);
  if (state.throttle > 0.12 || state.speed > 24) {
    renderer.drawMesh(aircraft.propellerDisc,
      multiplyMatrices(plane, composeMatrix([0, 0.1, -5.82], 0, 0, 0)),
      { transparent: true });
  }
  if (game.cameraMode !== 'cockpit') {
    renderer.drawMesh(aircraft.glass, plane, { transparent: true });
  }
  return { viewProjection, objective };
}
// --- HUD view model ---------------------------------------------------------------
function buildHudView(viewProjection, objective) {
  const { state } = game;
  const warnings = [];
  const ground = Math.max(heightAt(state.position[0], state.position[2]), WATER_LEVEL);
  const agl = state.position[1] - ground;
  if (state.stalled) warnings.push('⚠ STALL');
  if (!state.onGround && agl < 85 && state.verticalSpeed < -6
      && !(objective?.kind === 'land' && Math.abs(state.position[0]) < 90)) {
    warnings.push('⚠ TERRAIN — PULL UP');
  }
  if (!state.onGround && agl < 120 && !state.gearDown && state.speed < 62) warnings.push('⚠ GEAR');
  if (state.fuel < 14 && !state.onGround) warnings.push('⚠ LOW FUEL');
  if (state.gearDown && state.speed > 86) warnings.push('⚠ GEAR OVERSPEED');
  if (warnings.length && game.time > game.warningBeepTimer) {
    audio.warningBeep();
    game.warningBeepTimer = game.time + 0.85;
  }

  let objectiveView = null;
  if (objective?.position) {
    const dx = objective.position[0] - state.position[0];
    const dz = objective.position[2] - state.position[2];
    const bearingToTarget = Math.atan2(-dx, -dz);
    objectiveView = {
      label: objective.label,
      position: objective.position,
      distance: vec3.distance(state.position, objective.position),
      relativeBearing: wrapAngle(state.yaw - bearingToTarget) * -1,
      screen: projectToScreen(objective.position, viewProjection,
        window.innerWidth, window.innerHeight),
    };
  }

  // Glide slope + localiser when set up for runway 36 from the south.
  let glideSlope = null;
  let localiser = null;
  if (objective?.kind === 'land' && !state.onGround && state.position[2] > 480) {
    const idealAltitude = RUNWAY.elevation + (state.position[2] - 540) * 0.055;
    glideSlope = clamp((state.position[1] - idealAltitude) / 42, -2.4, 2.4);
    localiser = clamp(-state.position[0] / 55, -2.4, 2.4);
  }

  return {
    state,
    missionTitle: game.mission.title,
    objectiveText: objective?.text ?? '',
    objective: objectiveView,
    rings: game.rings,
    elapsed: game.mission.kind === 'free' ? null : game.elapsed,
    timerLabel: game.mission.parTime ? `PAR ${formatClock(game.mission.parTime)}` : 'MISSION TIME',
    warnings,
    cameraMode: game.cameraMode,
    time: game.time,
    glideSlope,
    localiser,
  };
}

function hudRatio() {
  return Math.min(window.devicePixelRatio || 1, 2);
}

let lastShotHudView = null;
function resizeHud() {
  const ratio = hudRatio();
  hudCanvas.width = Math.floor(window.innerWidth * ratio);
  hudCanvas.height = Math.floor(window.innerHeight * ratio);
  hudContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  // A capture-time resize clears the canvas; repaint the held shot frame.
  if (shotMode && lastShotHudView) {
    drawHud(hudContext, window.innerWidth, window.innerHeight, lastShotHudView);
  }
}
window.addEventListener('resize', resizeHud);
resizeHud();

// --- deterministic screenshot scenes ---------------------------------------------
function setupShotScene(name) {
  menuScreen.classList.add('hidden');
  game.screen = 'flying';
  game.time = 12.35;
  const scenes = {
    cover: {
      mission: 'ring-run',
      state: { position: [255, 318, 295], yaw: 0.34, pitch: 0.035, roll: 0.20,
        speed: 64, throttle: 0.80, onGround: false, gearDown: false, fuel: 88 },
      camera: 'chase',
      rings: [[140, 334, -30], [-90, 368, -540], [-520, 350, -1020], [-1020, 300, -820],
        [-1180, 260, -180], [-760, 220, 420], [-180, 200, 760], [520, 220, 700],
        [980, 270, 180], [760, 340, -520], [180, 410, -1080], [-420, 360, -1560]],
      elapsed: 47,
    },
    cockpit: {
      mission: 'ring-run',
      state: { position: [-38, 272, 760], yaw: 0.05, pitch: 0.01, roll: 0.07,
        speed: 49, throttle: 0.52, onGround: false, gearDown: true, fuel: 76 },
      camera: 'cockpit',
      rings: [[-12, 264, 415], [-260, 300, -60], [-640, 320, -520], [-1020, 300, -820],
        [-1180, 260, -180], [-760, 220, 420], [-180, 200, 760], [520, 220, 700],
        [980, 270, 180], [760, 340, -520], [180, 410, -1080], [-420, 360, -1560]],
      elapsed: 83,
      flaps: 0.5,
    },
    mission: {
      mission: 'ring-run',
      state: { position: [-745, 252, -405], yaw: 0.58, pitch: 0.02, roll: -0.30,
        speed: 71, throttle: 0.92, onGround: false, gearDown: false, fuel: 71 },
      camera: 'chase',
      rings: [[-1020, 232, -820], [-1180, 212, -180], [-760, 182, 420], [-180, 175, 760],
        [520, 200, 700], [980, 250, 180], [760, 330, -520], [180, 400, -1080]],
      elapsed: 64,
      cleared: 4,
    },
    landing: {
      mission: 'dusk-landing',
      state: { position: [16, 148, 1060], yaw: 0.012, pitch: -0.062, roll: 0.015,
        speed: 43, throttle: 0.30, onGround: false, gearDown: true, fuel: 58 },
      camera: 'chase',
      rings: [],
      elapsed: 58,
      flaps: 1,
    },
  };
  const scene = scenes[name] ?? scenes.cover;
  game.mission = missionById(scene.mission);
  game.state = createFlightState({ ...scene.state, gearTransit: scene.state.gearDown ? 1 : 0 });
  game.state.flaps = scene.flaps ?? 0;
  game.state.verticalSpeed = name === 'landing' ? -3.1 : 1.8;
  game.state.propAngle = 0.7 + shotSeed * 0.13;
  game.cameraMode = scene.camera;
  game.elapsed = scene.elapsed;
  game.rings = scene.rings.map((position, i) => ({
    position,
    yaw: Math.atan2(-(position[0] - scene.state.position[0]), -(position[2] - scene.state.position[2])),
    cleared: false,
  }));
  if (name === 'mission') {
    // Show progress: four earlier rings already cleared behind the pilot.
    for (let i = 0; i < (scene.cleared ?? 0); i++) {
      game.rings.unshift({
        position: [420 - i * 260, 230, 780 - i * 240],
        yaw: 0.4, cleared: true,
      });
    }
  }
  snapCameraBehindAircraft();
  if (scene.camera === 'cockpit') updateCamera(1);
}

// --- menu construction -------------------------------------------------------------
const cardsElement = document.getElementById('missionCards');
for (const mission of MISSIONS) {
  const card = document.createElement('button');
  card.className = 'card';
  card.innerHTML = `<div class="icon">${mission.icon}</div><h2>${mission.title}</h2>`
    + `<p>${mission.brief}</p><div class="meta">${mission.meta}</div>`;
  card.addEventListener('click', () => startMission(mission.id));
  cardsElement.appendChild(card);
}
document.getElementById('resumeBtn').addEventListener('click', () => setPaused(false));
document.getElementById('restartBtn').addEventListener('click', () => startMission(game.mission.id));
document.getElementById('quitBtn').addEventListener('click', backToMenu);
document.getElementById('againBtn').addEventListener('click', () => startMission(game.mission.id));
document.getElementById('menuBtn').addEventListener('click', backToMenu);

function setPaused(paused) {
  if (paused && game.screen === 'flying') {
    game.screen = 'paused';
    pauseScreen.classList.remove('hidden');
  } else if (!paused && game.screen === 'paused') {
    game.screen = 'flying';
    pauseScreen.classList.add('hidden');
  }
}
function backToMenu() {
  game.screen = 'menu';
  game.state = createFlightState();
  game.rings = freshRings(game.mission);
  pauseScreen.classList.add('hidden');
  debriefScreen.classList.add('hidden');
  menuScreen.classList.remove('hidden');
}

window.addEventListener('pointerdown', () => audio.unlock(), { once: false });
window.addEventListener('keydown', () => audio.unlock());

function handleActions() {
  for (const action of input.drainActions()) {
    if (action === 'pause') setPaused(game.screen === 'flying');
    if (game.screen !== 'flying') continue;
    if (action === 'gear') {
      game.state.gearDown = !game.state.gearDown;
      audio.gearClunk();
      showToast(game.state.gearDown ? 'GEAR DOWN' : 'GEAR UP', 1.2);
    }
    if (action === 'flaps') {
      game.state.flaps = game.state.flaps === 0 ? 0.5 : game.state.flaps < 1 ? 1 : 0;
      showToast(`FLAPS ${game.state.flaps === 0 ? 'UP' : game.state.flaps < 1 ? 'TAKEOFF' : 'FULL'}`, 1.2);
    }
    if (action === 'camera') {
      game.cameraMode = game.cameraMode === 'chase' ? 'cockpit'
        : game.cameraMode === 'cockpit' ? 'orbit' : 'chase';
      showToast(`${game.cameraMode.toUpperCase()} CAMERA`, 1.1);
    }
    if (action === 'mute') {
      audio.setMuted(!audio.muted);
      showToast(audio.muted ? 'SOUND OFF' : 'SOUND ON', 1.1);
    }
    if (action === 'restart') startMission(game.mission.id);
    if (action === 'drop') dropCargo();
  }
}

// --- main loop -----------------------------------------------------------------------
let lastTimestamp = performance.now();
let shotFramesRendered = 0;
function frame(now) {
  // Screenshot scenes render a few deterministic frames (so a late resize
  // cannot clear the HUD) and then hold, so a headless capture never waits
  // on an endless animation loop.
  if (!(shotMode && shotFramesRendered >= 1)) requestAnimationFrame(frame);
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  renderer.resize();
  handleActions();

  if (shotMode) {
    // Frozen, deterministic frame: only the prop and ring pulse breathe.
    game.state.propAngle += dt * 9;
    updateCamera(1);
    const { viewProjection, objective } = renderScene();
    lastShotHudView = buildHudView(viewProjection, objective);
    drawHud(hudContext, window.innerWidth, window.innerHeight, lastShotHudView);
    shotFramesRendered += 1;
    return;
  }

  game.time += dt;
  if (game.toastTimer > 0) {
    game.toastTimer -= dt;
    if (game.toastTimer <= 0) toastElement.classList.remove('show');
  }

  if (game.screen === 'flying') {
    game.elapsed += dt;
    const controls = input.readControls();
    // Sub-step the physics so fast frames never tunnel through a ring.
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      const events = stepFlight(game.state, controls, dt / steps, game.time);
      handleFlightEvents(events);
    }
    updateObjectives(dt);
  }
  updateCamera(dt);
  const { viewProjection, objective } = renderScene();
  if (game.screen === 'flying' || game.screen === 'paused') {
    drawHud(hudContext, window.innerWidth, window.innerHeight,
      buildHudView(viewProjection, objective));
  } else {
    hudContext.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
  audio.update(game.state, game.screen === 'flying');
}

if (shotMode) setupShotScene(shotMode);
requestAnimationFrame(frame);
