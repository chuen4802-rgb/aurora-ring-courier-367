// Mission board for the Aurora coast courier service. Each mission is a
// small contract: a spawn, an objective chain (rings, a drop zone, a landing)
// and a par time the debrief grades against. Ring yaw is derived from the
// course direction so every ring faces the pilot flying the line.
import { RUNWAY, TOWN, LIGHTHOUSE } from './terrain.js';

function makeCourse(points) {
  return points.map((position, index) => {
    const prev = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const dx = next[0] - prev[0];
    const dz = next[2] - prev[2];
    return { position, yaw: Math.atan2(-dx, -dz), cleared: false };
  });
}

const runwaySpawn = {
  position: [RUNWAY.x, RUNWAY.elevation + 2.7, 430],
  yaw: 0, pitch: 0, roll: 0, speed: 0, throttle: 0, onGround: true, gearDown: true,
};

export const MISSIONS = [
  {
    id: 'ring-run',
    icon: '◎',
    title: 'Ring Run',
    brief: 'Twelve courier rings from the coast to the mountain wall and home. '
      + 'Full throttle, clean lines — the clock is the only cargo.',
    meta: '12 rings · timed',
    kind: 'rings',
    parTime: 150,
    fuel: 100,
    spawn: runwaySpawn,
    rings: makeCourse([
      [0, 150, -780], [-520, 190, -1180], [-1020, 230, -820], [-1180, 210, -180],
      [-760, 180, 420], [-180, 165, 760], [520, 190, 700], [980, 240, 180],
      [760, 320, -520], [180, 390, -1080], [-420, 330, -1560], [60, 240, -980],
    ]),
    finish: 'land',
  },
  {
    id: 'cargo-drop',
    icon: '▣',
    title: 'Cargo Drop',
    brief: 'Medical supplies for the lighthouse keeper. Thread three guide rings, '
      + 'then drop the crate into the glowing zone by the light. Low and slow wins.',
    meta: '3 rings · 1 drop · land',
    kind: 'cargo',
    parTime: 210,
    fuel: 100,
    spawn: runwaySpawn,
    rings: makeCourse([
      [-320, 170, -420], [-720, 190, -640], [-980, 215, -760],
    ]),
    dropZone: { position: [LIGHTHOUSE.x + 90, 26, LIGHTHOUSE.z + 120], radius: 58 },
    finish: 'land',
  },
  {
    id: 'dusk-landing',
    icon: '✦',
    title: 'Dusk Landing',
    brief: 'You are on final approach in the last of the light, gear down, town '
      + 'lamps below. Grease it onto the runway and stop before the far threshold.',
    meta: 'Approach · graded landing',
    kind: 'landing',
    parTime: 95,
    fuel: 64,
    spawn: {
      position: [46, 235, 1750], yaw: 0.03, pitch: -0.055, roll: 0.02,
      speed: 52, throttle: 0.34, onGround: false, gearDown: true,
    },
    rings: makeCourse([[24, 205, 1320], [8, 150, 980]]),
    finish: 'land',
  },
  {
    id: 'canyon-courier',
    icon: '≋',
    title: 'Canyon Courier',
    brief: 'The urgent parcel goes through the canyon, not over it. Eight low rings, '
      + 'half a tank, walls on both sides. Throttle discipline is survival.',
    meta: '8 rings · low fuel',
    kind: 'rings',
    parTime: 170,
    fuel: 52,
    spawn: {
      position: [1010, 215, -260], yaw: 0, pitch: 0, roll: 0,
      speed: 58, throttle: 0.62, onGround: false, gearDown: false,
    },
    rings: makeCourse([
      [1060, 185, -760], [880, 165, -1120], [760, 150, -1480], [900, 145, -1840],
      [1180, 150, -2140], [1330, 175, -2480], [1120, 230, -2820], [720, 320, -3060],
    ]),
    finish: 'none',
  },
  {
    id: 'free-flight',
    icon: '☁',
    title: 'Free Flight',
    brief: 'No contract, no clock. Chase the aurora, buzz the lighthouse, '
      + 'practice your landings until the stars take over.',
    meta: 'Open sky · no timer',
    kind: 'free',
    parTime: 0,
    fuel: 100,
    spawn: runwaySpawn,
    rings: makeCourse([[0, 170, -820], [-640, 220, -520], [TOWN.x, 230, TOWN.z]]),
    finish: 'none',
  },
];

export function missionById(id) {
  return MISSIONS.find((mission) => mission.id === id) ?? MISSIONS[0];
}

// Fresh mutable copy of a mission's rings for one attempt.
export function freshRings(mission) {
  return mission.rings.map((ring) => ({ ...ring, position: [...ring.position], cleared: false }));
}
