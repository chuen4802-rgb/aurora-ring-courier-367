// The Aurora coast: procedural value-noise terrain with a western sea, a
// northern mountain wall, an eastern ridge, a lighthouse town, pine forests
// and a lit runway on the coastal plain. heightAt() is the single source of
// truth shared by the mesh, the flight model (ground collision) and missions.
import { GeometryBuilder, rgb, mixColour } from './geometry.js';
import { clamp, lerp, makeRng, smoothstep } from './math.js';

export const WORLD_SIZE = 7200;
export const WATER_LEVEL = 3;
export const RUNWAY = { x: 0, zNorth: -540, zSouth: 540, width: 38, elevation: 10 };
export const TOWN = { x: 720, z: 320, radius: 430 };
export const LIGHTHOUSE = { x: -1010, z: -720 };

// --- deterministic value noise ---------------------------------------------
function hashGrid(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hashGrid(ix, iz), b = hashGrid(ix + 1, iz);
  const c = hashGrid(ix, iz + 1), d = hashGrid(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}
function fbm(x, z, octaves = 4) {
  let sum = 0, amplitude = 0.55, frequency = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * frequency, z * frequency) * amplitude;
    total += amplitude;
    amplitude *= 0.52;
    frequency *= 2.13;
  }
  return sum / total;
}

export function heightAt(x, z) {
  // Coastal plain rising eastward; the sea takes everything west of x ~ -800.
  const coast = smoothstep(-1500, -250, x);
  let h = -26 + coast * 46;
  // Rolling farmland hills on the plain.
  h += (fbm(x / 620 + 7, z / 620 - 3) - 0.5) * 66 * coast;
  // Northern mountain wall and eastern ridge, ridged noise for sharp crests.
  const northMask = smoothstep(-900, -2400, z);
  const eastMask = smoothstep(1250, 2600, x);
  const ridge = 1 - Math.abs(fbm(x / 900 + 21, z / 900 + 5) * 2 - 1);
  h += Math.pow(ridge, 2.1) * 560 * Math.max(northMask, eastMask * 0.85);
  h += northMask * 130 + eastMask * 90;
  // A canyon carved through the north-east foothills for the courier run:
  // a winding low corridor the Canyon Courier mission threads.
  const canyonCentreX = 1050 + Math.sin(z / 520) * 260;
  const canyonDist = Math.abs(x - canyonCentreX);
  const canyonMask = smoothstep(340, 90, canyonDist) * smoothstep(-500, -1100, z) * smoothstep(-3300, -2600, z);
  h = lerp(h, 58 + (fbm(x / 300, z / 300 + 9) - 0.5) * 22, canyonMask * 0.92);
  // Flatten the airfield strip and the town plateau so buildings sit level.
  const runwayDist = Math.hypot(Math.max(Math.abs(x - RUNWAY.x) - 60, 0),
    Math.max(Math.abs(z) - 640, 0));
  h = lerp(RUNWAY.elevation, h, smoothstep(40, 340, runwayDist));
  const townDist = Math.hypot(x - TOWN.x, z - TOWN.z);
  h = lerp(17, h, smoothstep(TOWN.radius * 0.55, TOWN.radius * 1.25, townDist));
  return h;
}

export function isOverWater(x, z) { return heightAt(x, z) < WATER_LEVEL; }

// --- terrain colour ramp: sand, meadow, forest, rock, snow ------------------
const PALETTE = {
  seabed: rgb(64, 92, 96), sand: rgb(232, 196, 140), meadow: rgb(106, 158, 84),
  dryGrass: rgb(172, 164, 92), forest: rgb(52, 104, 62), rock: rgb(128, 112, 104),
  scree: rgb(156, 140, 128), snow: rgb(248, 244, 238),
};
function terrainColour(x, z, h, slope) {
  const variation = fbm(x / 260 + 31, z / 260 - 14, 3);
  let colour;
  if (h < WATER_LEVEL + 1.5) colour = mixColour(PALETTE.seabed, PALETTE.sand, smoothstep(-14, 4, h));
  else if (h < 9) colour = mixColour(PALETTE.sand, PALETTE.meadow, smoothstep(5, 10, h));
  else if (h < 95) colour = mixColour(PALETTE.meadow, PALETTE.forest, smoothstep(0.35, 0.72, variation));
  else if (h < 210) colour = mixColour(PALETTE.forest, PALETTE.dryGrass, smoothstep(95, 210, h));
  else if (h < 360) colour = mixColour(PALETTE.dryGrass, PALETTE.rock, smoothstep(210, 340, h));
  else colour = mixColour(PALETTE.scree, PALETTE.snow, smoothstep(360, 470, h));
  if (slope > 0.55 && h > 26) colour = mixColour(colour, PALETTE.rock, smoothstep(0.55, 1.15, slope) * 0.85);
  const tint = 0.92 + variation * 0.16;
  return [colour[0] * tint, colour[1] * tint, colour[2] * tint, 1];
}

function buildTerrainMesh(gl) {
  const builder = new GeometryBuilder();
  const cells = 160;
  const step = WORLD_SIZE / cells;
  const half = WORLD_SIZE / 2;
  const heights = [];
  for (let iz = 0; iz <= cells; iz++) {
    heights.push([]);
    for (let ix = 0; ix <= cells; ix++) {
      heights[iz].push(heightAt(-half + ix * step, -half + iz * step));
    }
  }
  for (let iz = 0; iz < cells; iz++) {
    for (let ix = 0; ix < cells; ix++) {
      const x0 = -half + ix * step, z0 = -half + iz * step;
      const x1 = x0 + step, z1 = z0 + step;
      const h00 = heights[iz][ix], h10 = heights[iz][ix + 1];
      const h01 = heights[iz + 1][ix], h11 = heights[iz + 1][ix + 1];
      const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00), Math.abs(h11 - h10)) / step;
      const c00 = terrainColour(x0, z0, h00, slope);
      const c10 = terrainColour(x1, z0, h10, slope);
      const c01 = terrainColour(x0, z1, h01, slope);
      const c11 = terrainColour(x1, z1, h11, slope);
      // Alternate the diagonal so the facets do not line up in stripes.
      if ((ix + iz) % 2 === 0) {
        builder.triangle([x0, h00, z0], [x0, h01, z1], [x1, h11, z1], c00, 0, c01, c11);
        builder.triangle([x0, h00, z0], [x1, h11, z1], [x1, h10, z0], c00, 0, c11, c10);
      } else {
        builder.triangle([x0, h00, z0], [x0, h01, z1], [x1, h10, z0], c00, 0, c01, c10);
        builder.triangle([x1, h10, z0], [x0, h01, z1], [x1, h11, z1], c10, 0, c01, c11);
      }
    }
  }
  return builder.build(gl);
}

function buildWaterMesh(gl) {
  const builder = new GeometryBuilder();
  const half = WORLD_SIZE / 2;
  const sea = rgb(38, 112, 138, 0.84);
  builder.quad([-half, WATER_LEVEL, -half], [-half, WATER_LEVEL, half],
    [half, WATER_LEVEL, half], [half, WATER_LEVEL, -half], sea);
  // Sun-glitter lane: short warm dashes scattered on the western sea.
  const rng = makeRng(4242);
  for (let i = 0; i < 260; i++) {
    const x = -3300 + rng() * 2400;
    const z = -2600 + rng() * 4400;
    if (heightAt(x, z) > WATER_LEVEL - 2) continue;
    const len = 26 + rng() * 90;
    const warm = rng() > 0.35;
    builder.quad([x, WATER_LEVEL + 0.35, z], [x + len, WATER_LEVEL + 0.35, z + 3],
      [x + len, WATER_LEVEL + 0.35, z + 7], [x, WATER_LEVEL + 0.35, z + 4],
      warm ? rgb(255, 176, 96, 0.5) : rgb(190, 230, 240, 0.4), 0.55);
  }
  return builder.build(gl);
}

// --- airfield, town, lighthouse, forest -------------------------------------
function buildRunway(builder) {
  const y = RUNWAY.elevation;
  const asphalt = rgb(52, 54, 62), marking = rgb(245, 242, 230);
  builder.box(RUNWAY.x, y + 0.25, 0, RUNWAY.width + 14, 0.5, 1180, rgb(70, 72, 78));
  builder.box(RUNWAY.x, y + 0.55, 0, RUNWAY.width, 0.5, 1100, asphalt);
  for (let z = -500; z <= 500; z += 62) { // centreline dashes
    builder.box(RUNWAY.x, y + 0.85, z, 1.6, 0.18, 30, marking, { emissive: 0.12 });
  }
  for (const endZ of [-505, 505]) { // threshold piano keys
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      builder.box(RUNWAY.x + i * 4.6, y + 0.85, endZ, 2.6, 0.18, 42, marking, { emissive: 0.12 });
    }
  }
  for (const side of [-1, 1]) { // edge stripes + edge lights
    builder.box(RUNWAY.x + side * (RUNWAY.width / 2 - 1.2), y + 0.85, 0, 1.1, 0.18, 1080, marking);
    for (let z = -540; z <= 540; z += 60) {
      builder.box(RUNWAY.x + side * (RUNWAY.width / 2 + 3.4), y + 1.1, z, 1.1, 1.4, 1.1,
        rgb(255, 214, 130), { emissive: 1.5 });
    }
  }
  // Approach light gantries south of the threshold, guiding the dusk landing.
  for (let i = 1; i <= 7; i++) {
    const z = 560 + i * 62;
    builder.box(RUNWAY.x, y + 2.2, z, 15 - i * 0.8, 0.7, 0.7, rgb(90, 92, 100));
    for (let k = -2; k <= 2; k++) {
      builder.box(RUNWAY.x + k * 3.4, y + 2.2, z, 1.2, 1.2, 1.2, rgb(255, 240, 200), { emissive: 1.8 });
    }
  }
  // PAPI glide-path lights beside the south threshold: two white, two red.
  for (let i = 0; i < 4; i++) {
    builder.box(RUNWAY.x - 30 - i * 4, y + 1.4, 452, 2, 1.6, 2,
      i < 2 ? rgb(255, 250, 235) : rgb(255, 64, 48), { emissive: 1.9 });
  }
  // Hangars, tower and a windsock at the field's east apron.
  const hangar = rgb(148, 96, 74), roof = rgb(96, 70, 66);
  for (const z of [-260, -120, 40]) {
    builder.box(150, y + 11, z, 64, 22, 92, hangar, { topColour: roof });
    builder.box(117, y + 9, z, 2, 18, 70, rgb(70, 66, 72));
  }
  builder.box(190, y + 30, 210, 18, 60, 18, rgb(226, 214, 196));
  builder.box(190, y + 66, 210, 26, 12, 26, rgb(120, 190, 220), { emissive: 0.7 });
  builder.box(190, y + 75, 210, 28, 3, 28, roof);
  builder.cylinder(-70, y, 300, 0.7, 17, rgb(230, 230, 230), 6);
  builder.cone(-66, y + 15.4, 300, 2.6, 1, rgb(255, 128, 48), 8, 0.35);
  builder.box(120, y + 0.4, 0, 150, 0.4, 700, rgb(84, 86, 92)); // apron
}

function buildTown(builder, rng) {
  const walls = [rgb(238, 222, 196), rgb(232, 196, 168), rgb(214, 200, 188), rgb(240, 230, 210), rgb(222, 178, 150)];
  const roofs = [rgb(150, 74, 58), rgb(120, 66, 60), rgb(96, 84, 96), rgb(166, 92, 62)];
  for (let i = 0; i < 150; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.pow(rng(), 0.6) * TOWN.radius * 0.92;
    const x = TOWN.x + Math.cos(angle) * dist;
    const z = TOWN.z + Math.sin(angle) * dist * 0.82;
    const ground = heightAt(x, z);
    if (ground < 6) continue;
    const w = 16 + rng() * 22, d = 16 + rng() * 22, h = 11 + rng() * 26;
    const yaw = (rng() - 0.5) * 0.7;
    builder.box(x, ground + h / 2, z, w, h, d, walls[(rng() * walls.length) | 0],
      { yaw, topColour: roofs[(rng() * roofs.length) | 0] });
    // Lit windows: the town switching its lamps on for the evening.
    const windows = 2 + ((rng() * 5) | 0);
    for (let k = 0; k < windows; k++) {
      const wx = x + (rng() - 0.5) * w * 0.8;
      const wz = z + (rng() - 0.5) * d * 0.8;
      builder.box(wx, ground + 3 + rng() * (h - 5), wz, 2.1, 2.8, 2.1,
        rng() > 0.25 ? rgb(255, 196, 104) : rgb(190, 226, 255), { emissive: 1.6 });
    }
  }
  // Church spire and harbour cranes give the town a silhouette.
  builder.box(TOWN.x - 60, 44, TOWN.z - 40, 30, 54, 30, rgb(240, 232, 214));
  builder.cone(TOWN.x - 60, 71, TOWN.z - 40, 17, 46, rgb(84, 96, 110), 4);
  builder.box(TOWN.x - 60, 92, TOWN.z - 40, 6, 10, 6, rgb(255, 210, 130), { emissive: 1.4 });
  for (const dz of [-160, 60]) {
    builder.box(TOWN.x - 330, 34, TOWN.z + dz, 5, 52, 5, rgb(210, 120, 64));
    builder.box(TOWN.x - 300, 58, TOWN.z + dz, 66, 4, 4, rgb(210, 120, 64));
  }
  // Street lamps along the shore road.
  for (let i = 0; i < 26; i++) {
    const x = TOWN.x - 380 + i * 30;
    const z = TOWN.z + 250 + Math.sin(i * 0.7) * 26;
    builder.box(x, heightAt(x, z) + 6, z, 1.4, 1.4, 1.4, rgb(255, 204, 120), { emissive: 1.7 });
  }
}

function buildLighthouseAndBoats(builder, rng) {
  const { x, z } = LIGHTHOUSE;
  const ground = Math.max(heightAt(x, z), 2);
  builder.cylinder(x, ground, z, 13, 16, rgb(120, 116, 112), 10);
  for (let i = 0; i < 5; i++) {
    builder.cylinder(x, ground + 16 + i * 17, z, 9.5 - i * 0.9, 17,
      i % 2 ? rgb(226, 64, 52) : rgb(246, 240, 228), 12);
  }
  builder.cylinder(x, ground + 101, z, 8, 11, rgb(255, 224, 150), 10, 1.9);
  builder.cone(x, ground + 112, z, 10, 13, rgb(52, 56, 68), 10);
  builder.box(x + 34, ground + 8, z + 26, 30, 15, 22, rgb(240, 230, 212), { topColour: rgb(150, 74, 58) });
  // Fishing boats with cabin lights, anchored off the coast.
  for (let i = 0; i < 12; i++) {
    const bx = -1350 + rng() * 620, bz = -1500 + rng() * 2600;
    if (heightAt(bx, bz) > WATER_LEVEL - 3) continue;
    const yaw = rng() * Math.PI;
    builder.box(bx, WATER_LEVEL + 2.4, bz, 9, 4.4, 30, rgb(196, 84, 62), { yaw });
    builder.box(bx, WATER_LEVEL + 7.6, bz, 7, 6, 9, rgb(242, 238, 228), { yaw });
    builder.box(bx, WATER_LEVEL + 12.4, bz, 2, 2, 2, rgb(255, 214, 130), { emissive: 1.8 });
  }
}

function buildForestAndRocks(builder, rng) {
  const pine = rgb(38, 88, 54), pineLight = rgb(56, 116, 66), trunk = rgb(96, 70, 50);
  let planted = 0;
  for (let i = 0; i < 2600 && planted < 850; i++) {
    const x = -2600 + rng() * 5600;
    const z = -3400 + rng() * 6400;
    const h = heightAt(x, z);
    if (h < 12 || h > 240) continue;
    if (Math.abs(x) < 190 && Math.abs(z) < 760) continue;              // airfield
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.radius) continue;    // town
    if (fbm(x / 420 + 4, z / 420, 2) < 0.52) continue;                 // forest clumps
    const scale = 0.75 + rng() * 0.9;
    builder.cylinder(x, h - 1, z, 1.1 * scale, 7 * scale, trunk, 5);
    builder.cone(x, h + 4 * scale, z, 7.5 * scale, 19 * scale, rng() > 0.5 ? pine : pineLight, 7);
    builder.cone(x, h + 13 * scale, z, 5 * scale, 15 * scale, pineLight, 7);
    planted++;
  }
  for (let i = 0; i < 130; i++) {
    const x = -2200 + rng() * 5200, z = -3200 + rng() * 6000;
    const h = heightAt(x, z);
    if (h < 8) continue;
    const s = 3 + rng() * 9;
    builder.blob(x, h + s * 0.3, z, s, s * 0.62, s * 0.85, rgb(138, 128, 120), 0, 4, 7);
  }
  // Wind turbines turning slowly on the eastern ridge (static blades; the
  // beacon on each nacelle blinks in the emissive pass).
  for (let i = 0; i < 6; i++) {
    const x = 1780 + i * 210, z = -420 + i * 330;
    const h = heightAt(x, z);
    builder.cylinder(x, h, z, 3.2, 92, rgb(238, 240, 244), 8);
    builder.box(x, h + 94, z, 9, 7, 20, rgb(238, 240, 244));
    builder.box(x, h + 99, z, 2.4, 2.4, 2.4, rgb(255, 70, 60), { emissive: 1.8 });
    for (let blade = 0; blade < 3; blade++) {
      const a = (blade / 3) * Math.PI * 2 + i;
      builder.box(x + Math.cos(a) * 24, h + 94 + Math.sin(a) * 24, z - 11,
        3.4, 50, 1.2, rgb(246, 248, 250), { yaw: 0 });
    }
  }
}

export function buildWorld(gl) {
  const rng = makeRng(20261219);
  const details = new GeometryBuilder();
  buildRunway(details);
  buildTown(details, rng);
  buildLighthouseAndBoats(details, rng);
  buildForestAndRocks(details, rng);
  return {
    terrain: buildTerrainMesh(gl),
    water: buildWaterMesh(gl),
    details: details.build(gl),
  };
}

export { clamp };
