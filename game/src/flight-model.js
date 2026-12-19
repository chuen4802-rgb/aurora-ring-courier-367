// Flight model: throttle, lift and stall, drag, coordinated turns, ground
// roll, touchdown grading, fuel burn, airframe damage and dusk wind shear.
// Deliberately forgiving at low speed (this is a courier game, not a check
// ride) but honest about energy: climb bleeds speed, bank costs lift, and a
// slow steep turn will drop a wing.
import { clamp, lerp, wrapAngle } from './math.js';
import { heightAt, RUNWAY, WATER_LEVEL } from './terrain.js';

export const STALL_SPEED = 27;      // m/s, clean wing
export const MAX_SPEED = 118;
export const GEAR_HEIGHT = 2.7;

export function createFlightState(spawn = {}) {
  return {
    position: spawn.position ? [...spawn.position] : [RUNWAY.x, RUNWAY.elevation + GEAR_HEIGHT, 430],
    yaw: spawn.yaw ?? 0,             // 0 = north (-Z); heading deg = -yaw
    pitch: spawn.pitch ?? 0,
    roll: spawn.roll ?? 0,           // positive = banked right
    speed: spawn.speed ?? 0,         // m/s along the flight path
    verticalSpeed: 0,
    throttle: spawn.throttle ?? 0,
    fuel: spawn.fuel ?? 100,         // percent
    damage: spawn.damage ?? 0,       // percent; 100 = written off
    gearDown: spawn.gearDown ?? true,
    gearTransit: spawn.gearDown === false ? 0 : 1,
    flaps: 0,                        // 0, 0.5 or 1
    onGround: spawn.onGround ?? true,
    stalled: false,
    gForce: 1,
    buffet: 0,                       // stall / turbulence shake amount
    propAngle: 0,
    touchdown: null,                 // last landing grade, for the debrief
    crashed: false,
    crashReason: '',
  };
}

export function stallSpeedFor(state) {
  return STALL_SPEED - state.flaps * 6 + Math.abs(Math.sin(state.roll)) * 7;
}

function applyDamage(state, amount, events, reason) {
  if (amount <= 0) return;
  state.damage = clamp(state.damage + amount, 0, 100);
  events.push({ type: 'damage', amount, reason });
  if (state.damage >= 100 && !state.crashed) {
    state.crashed = true;
    state.crashReason = reason;
    events.push({ type: 'crash', reason });
  }
}

// Grade a touchdown from sink rate, bank and alignment with the runway.
export function gradeTouchdown(state, sinkRate) {
  const onRunway = Math.abs(state.position[0] - RUNWAY.x) < RUNWAY.width / 2 + 6
    && Math.abs(state.position[2]) < 560;
  const bank = Math.abs(state.roll);
  if (sinkRate > 11 || bank > 0.62 || state.speed > 78) return { grade: 'crash', onRunway, sinkRate };
  if (sinkRate > 6.5 || bank > 0.34) return { grade: 'hard', onRunway, sinkRate };
  if (sinkRate > 3.2 || bank > 0.16) return { grade: 'firm', onRunway, sinkRate };
  return { grade: 'greased', onRunway, sinkRate };
}

export function stepFlight(state, controls, dt, timeSeconds) {
  const events = [];
  if (state.crashed) {
    state.speed = Math.max(0, state.speed - 26 * dt);
    state.throttle = 0;
    return events;
  }
  const groundHeight = Math.max(heightAt(state.position[0], state.position[2]), WATER_LEVEL - 1);
  const altitudeAboveGround = state.position[1] - groundHeight;

  // --- throttle, flaps, gear -------------------------------------------------
  state.throttle = clamp(state.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  if (state.fuel <= 0) state.throttle = 0;
  const gearTarget = state.gearDown ? 1 : 0;
  state.gearTransit = clamp(state.gearTransit + Math.sign(gearTarget - state.gearTransit) * dt * 0.55, 0, 1);
  state.fuel = Math.max(0, state.fuel - dt * (0.10 + state.throttle * 0.55));

  // --- attitude control, authority grows with airspeed -----------------------
  const authority = clamp(state.speed / 46, 0.18, 1.15);
  const pitchRate = controls.pitch * 0.85 * authority;
  state.pitch = clamp(state.pitch + pitchRate * dt, -0.92, 0.82);
  const rollRate = controls.roll * 2.1 * authority;
  state.roll = clamp(state.roll + rollRate * dt, -1.25, 1.25);
  if (controls.roll === 0 && !state.onGround) {
    state.roll = lerp(state.roll, 0, dt * 0.55); // gentle self-levelling
  }
  if (state.onGround) {
    state.roll = lerp(state.roll, 0, dt * 6);
    if (state.speed < 31) state.pitch = lerp(state.pitch, 0.015, dt * 5);
    state.yaw -= controls.rudder * dt * clamp(state.speed / 22, 0, 0.55); // nose-wheel steering
  } else {
    // Coordinated turn from bank, plus a little rudder authority.
    const turnRate = (Math.tan(clamp(state.roll, -1.1, 1.1)) * 9.81) / Math.max(state.speed, 24);
    state.yaw -= (turnRate + controls.rudder * 0.16 * authority) * dt;
  }
  state.yaw = wrapAngle(state.yaw);

  // --- energy: thrust, drag, gravity along the flight path -------------------
  const gearDrag = state.gearTransit * 0.55;
  const flapDrag = state.flaps * 1.15;
  const inducedDrag = Math.pow(Math.abs(Math.sin(state.roll)), 2) * 2.4;
  const thrust = state.throttle * 15.5 * (state.damage > 70 ? 0.55 : 1);
  const parasiteDrag = 0.00145 * state.speed * state.speed;
  let acceleration = thrust - parasiteDrag - gearDrag - flapDrag - inducedDrag
    - Math.sin(state.pitch) * 9.4;
  if (state.onGround) {
    acceleration -= 0.55 + (controls.brake ? 7.5 : 0) + state.speed * 0.012;
    if (state.speed <= 0.05 && state.throttle < 0.08) acceleration = Math.max(acceleration, 0);
  }
  state.speed = clamp(state.speed + acceleration * dt, 0, MAX_SPEED);

  // --- lift, stall and vertical speed ----------------------------------------
  const stallSpeed = stallSpeedFor(state);
  state.stalled = !state.onGround && state.speed < stallSpeed;
  const liftFactor = clamp(state.speed / (stallSpeed * 1.22), 0, 1);
  let verticalSpeed = Math.sin(state.pitch) * state.speed * (0.35 + 0.65 * liftFactor);
  if (state.stalled) {
    verticalSpeed -= (stallSpeed - state.speed) * 0.55 + 2.2;
    state.pitch -= dt * 0.5; // nose drops to regain speed
    state.roll += Math.sin(timeSeconds * 9.1) * dt * 0.55; // wing rock
  }
  // Dusk wind shear and mountain turbulence: stronger low over the ridge.
  const turbulence = clamp((altitudeAboveGround < 130 ? 0.5 : 0.16)
    + (state.position[2] < -1300 ? 0.35 : 0), 0, 1);
  const gust = Math.sin(timeSeconds * 1.7 + state.position[0] * 0.004)
    + Math.sin(timeSeconds * 2.9 + state.position[2] * 0.003) * 0.6;
  if (!state.onGround) verticalSpeed += gust * turbulence * 1.15;
  state.buffet = lerp(state.buffet,
    (state.stalled ? 1 : 0) + turbulence * Math.abs(gust) * 0.28, dt * 5);
  state.verticalSpeed = lerp(state.verticalSpeed, verticalSpeed, clamp(dt * 3.2, 0, 1));

  // G-force from bank and pitch rate; sustained overstress bends the airframe.
  state.gForce = lerp(state.gForce,
    1 / Math.max(Math.cos(state.roll), 0.35) + Math.abs(pitchRate) * state.speed * 0.012,
    clamp(dt * 4, 0, 1));
  if (!state.onGround && state.gForce > 4.6) {
    applyDamage(state, (state.gForce - 4.6) * dt * 3.2, events, 'Overstressed the airframe');
  }

  // --- integrate position ------------------------------------------------------
  const forwardX = -Math.sin(state.yaw);
  const forwardZ = -Math.cos(state.yaw);
  const horizontalSpeed = state.speed * Math.cos(state.pitch);
  const crosswind = state.onGround ? 0 : 2.6; // steady dusk breeze off the sea
  state.position[0] += (forwardX * horizontalSpeed + crosswind) * dt;
  state.position[2] += forwardZ * horizontalSpeed * dt;
  if (!state.onGround || state.speed > 31) {
    state.position[1] += state.verticalSpeed * dt;
  }
  // Soft world edge: a gentle headwind wall far beyond the coast.
  const edge = 3350;
  state.position[0] = clamp(state.position[0], -edge, edge);
  state.position[2] = clamp(state.position[2], -edge, edge);
  state.position[1] = Math.min(state.position[1], 1500);

  // --- ground contact ----------------------------------------------------------
  const rideHeight = state.gearTransit > 0.6 ? GEAR_HEIGHT : 1.25;
  const floorY = groundHeight + rideHeight;
  const wasAirborne = !state.onGround;
  if (state.position[1] <= floorY) {
    const sinkRate = Math.max(0, -state.verticalSpeed);
    state.position[1] = floorY;
    if (wasAirborne && state.speed > 4) {
      const verdict = gradeTouchdown(state, sinkRate);
      state.touchdown = { ...verdict, speed: state.speed };
      events.push({ type: 'touchdown', ...verdict });
      if (verdict.grade === 'crash') {
        applyDamage(state, 100, events, 'Crashed on touchdown');
      } else if (verdict.grade === 'hard') {
        applyDamage(state, 16 + sinkRate, events, 'Hard landing');
      } else if (!state.gearDown && state.speed > 18) {
        applyDamage(state, 22, events, 'Belly landing');
        events.push({ type: 'belly-landing' });
      }
      if (groundHeight < WATER_LEVEL && state.speed > 16) {
        applyDamage(state, 100, events, 'Ditched in the sea');
      }
    }
    state.onGround = true;
    state.verticalSpeed = Math.max(state.verticalSpeed, 0);
    // Rolling into rising terrain at speed hurts.
    const aheadHeight = heightAt(
      state.position[0] + forwardX * 26, state.position[2] + forwardZ * 26);
    if (state.speed > 34 && aheadHeight > groundHeight + 13) {
      applyDamage(state, 100, events, 'Flew into rising terrain');
    }
  } else if (state.position[1] > floorY + 1.6 && state.speed > 24) {
    state.onGround = false;
  }
  // Terrain strike while airborne (cliff face, canyon wall).
  if (!state.onGround && altitudeAboveGround < 1.1 && state.speed > 30) {
    applyDamage(state, 100, events, 'Struck the terrain');
  }

  state.propAngle += dt * (4 + state.throttle * 46 + state.speed * 0.12);
  return events;
}
