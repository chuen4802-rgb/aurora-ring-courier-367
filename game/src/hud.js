// Heads-up display and cockpit instruments, drawn on a 2D canvas over the
// 3D view: speed and altitude tapes, compass strip, attitude indicator,
// throttle/fuel/damage bars, objective marker, warnings and a minimap.
// In cockpit camera the lower third becomes a lit instrument panel.
import { clamp, formatClock, headingDegrees, radToDeg } from './math.js';

const INK = '#ffeec4';
const DIM = 'rgba(255,238,196,0.62)';
const PANEL = 'rgba(14,18,38,0.58)';
const ACCENT = '#7de8c3';
const GOLD = '#ffd166';
const RED = '#ff5a4e';

function roundedPanel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, value, x, y, { size = 15, colour = INK, align = 'left', weight = 700 } = {}) {
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(value, x, y);
}

function drawTape(ctx, x, y, w, h, value, step, format, label, dangerBelow = null) {
  roundedPanel(ctx, x, y, w, h, 12);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y + 6, w, h - 12); ctx.clip();
  const centreY = y + h / 2;
  const pxPerUnit = h / (step * 4.2);
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v < value + step * 3.6; v += step) {
    if (v < 0) continue;
    const ty = centreY - (v - value) * pxPerUnit;
    const major = Math.round(v / step) % 2 === 0;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? RED : DIM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x + w - (major ? 22 : 13), ty);
    ctx.lineTo(x + w - 4, ty);
    ctx.stroke();
    if (major) text(ctx, format(v), x + 8, ty, { size: 14, colour: dangerBelow !== null && v < dangerBelow ? RED : INK });
  }
  ctx.restore();
  // Current-value window with a pointer.
  ctx.fillStyle = 'rgba(10,14,30,0.92)';
  ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6;
  const boxW = w - 12, boxH = 34;
  ctx.beginPath(); ctx.rect(x + 6, centreY - boxH / 2, boxW, boxH); ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + w - 6, centreY - 8); ctx.lineTo(x + w + 7, centreY); ctx.lineTo(x + w - 6, centreY + 8);
  ctx.closePath(); ctx.fillStyle = GOLD; ctx.fill();
  text(ctx, format(value), x + w / 2, centreY + 1, { size: 21, align: 'center', weight: 800 });
  text(ctx, label, x + w / 2, y + 17, { size: 11, colour: DIM, align: 'center', weight: 800 });
}

function drawCompass(ctx, cx, y, heading) {
  const w = 430, h = 40;
  roundedPanel(ctx, cx - w / 2, y, w, h, 12);
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - w / 2 + 6, y, w - 12, h); ctx.clip();
  const pxPerDegree = w / 110;
  for (let offset = -70; offset <= 70; offset += 5) {
    const value = ((Math.round((heading + offset) / 5) * 5) % 360 + 360) % 360;
    const exactOffset = ((value - heading + 540) % 360) - 180;
    const tx = cx + exactOffset * pxPerDegree;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[value];
    ctx.strokeStyle = DIM; ctx.lineWidth = value % 15 === 0 ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(tx, y + h - 8); ctx.lineTo(tx, y + h - (value % 15 === 0 ? 18 : 13)); ctx.stroke();
    if (cardinal) text(ctx, cardinal, tx, y + 15, { size: 15, align: 'center', colour: cardinal === 'N' ? GOLD : INK, weight: 800 });
    else if (value % 30 === 0) text(ctx, String(value / 10).padStart(2, '0'), tx, y + 15, { size: 12, align: 'center', colour: DIM });
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(cx - 8, y + 2); ctx.lineTo(cx + 8, y + 2); ctx.lineTo(cx, y + 14);
  ctx.closePath(); ctx.fillStyle = GOLD; ctx.fill();
}

export function drawAttitude(ctx, cx, cy, radius, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const pitchOffset = clamp(radToDeg(pitch), -42, 42) * (radius / 46);
  const sky = ctx.createLinearGradient(0, -radius * 1.6, 0, 0);
  sky.addColorStop(0, '#3d6fb8'); sky.addColorStop(1, '#9fd0e8');
  ctx.fillStyle = sky;
  ctx.fillRect(-radius * 1.7, -radius * 1.7 + pitchOffset, radius * 3.4, radius * 1.7);
  const ground = ctx.createLinearGradient(0, 0, 0, radius * 1.6);
  ground.addColorStop(0, '#b07a4a'); ground.addColorStop(1, '#6e4a30');
  ctx.fillStyle = ground;
  ctx.fillRect(-radius * 1.7, pitchOffset, radius * 3.4, radius * 1.7);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-radius * 1.7, pitchOffset - 1.4, radius * 3.4, 2.8);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  for (const ladder of [-20, -10, 10, 20]) {
    const ly = pitchOffset - ladder * (radius / 46);
    const half = ladder % 20 === 0 ? radius * 0.34 : radius * 0.2;
    ctx.beginPath(); ctx.moveTo(-half, ly); ctx.lineTo(half, ly); ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel.
  ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.62, cy); ctx.lineTo(cx - radius * 0.2, cy);
  ctx.lineTo(cx - radius * 0.2, cy + radius * 0.16);
  ctx.moveTo(cx + radius * 0.62, cy); ctx.lineTo(cx + radius * 0.2, cy);
  ctx.lineTo(cx + radius * 0.2, cy + radius * 0.16);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(20,22,40,0.95)'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(cx, cy, radius + 3, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,217,138,0.55)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, radius + 7, 0, Math.PI * 2); ctx.stroke();
  // Bank pointer.
  const bankAngle = -Math.PI / 2 - roll;
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(bankAngle) * (radius - 3), cy + Math.sin(bankAngle) * (radius - 3));
  ctx.lineTo(cx + Math.cos(bankAngle + 0.14) * (radius - 15), cy + Math.sin(bankAngle + 0.14) * (radius - 15));
  ctx.lineTo(cx + Math.cos(bankAngle - 0.14) * (radius - 15), cy + Math.sin(bankAngle - 0.14) * (radius - 15));
  ctx.closePath(); ctx.fill();
}

function drawBar(ctx, x, y, w, label, fraction, colour, valueText) {
  text(ctx, label, x, y, { size: 11, colour: DIM, weight: 800 });
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x + 52, y - 5, w, 10);
  ctx.fillStyle = colour;
  ctx.fillRect(x + 52, y - 5, w * clamp(fraction, 0, 1), 10);
  text(ctx, valueText, x + 60 + w, y, { size: 12, colour: INK });
}

function drawMinimap(ctx, cx, cy, radius, view) {
  const { state, rings, objective } = view;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = 'rgba(24,58,86,0.88)'; ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  const scale = radius / 3300;
  const mapX = (wx) => cx + wx * scale;
  const mapY = (wz) => cy + wz * scale;
  // Landmass silhouette: coast running north-south, mountains shaded north.
  ctx.fillStyle = 'rgba(74,116,72,0.95)';
  ctx.beginPath();
  ctx.moveTo(mapX(-820), cy - radius);
  for (let z = -3300; z <= 3300; z += 330) {
    ctx.lineTo(mapX(-820 + Math.sin(z / 700) * 190), mapY(z));
  }
  ctx.lineTo(cx + radius, cy + radius); ctx.lineTo(cx + radius, cy - radius);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(150,138,128,0.8)';
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 0.34);
  ctx.fillStyle = 'rgba(255,214,130,0.95)';
  ctx.fillRect(mapX(720) - 7, mapY(320) - 7, 14, 14); // town
  ctx.strokeStyle = '#f4ecd9'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(mapX(0), mapY(-540)); ctx.lineTo(mapX(0), mapY(540)); ctx.stroke();
  for (const ring of rings ?? []) {
    ctx.fillStyle = ring.cleared ? 'rgba(125,232,195,0.4)' : GOLD;
    ctx.beginPath(); ctx.arc(mapX(ring.position[0]), mapY(ring.position[2]), 3.4, 0, Math.PI * 2); ctx.fill();
  }
  if (objective?.position) {
    ctx.strokeStyle = ACCENT; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mapX(objective.position[0]), mapY(objective.position[2]), 8, 0, Math.PI * 2); ctx.stroke();
  }
  // Aircraft arrow.
  ctx.translate(mapX(state.position[0]), mapY(state.position[2]));
  ctx.rotate(-state.yaw);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,217,138,0.5)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
  text(ctx, 'N', cx, cy - radius + 11, { size: 12, align: 'center', colour: GOLD, weight: 800 });
}

function drawObjectiveMarker(ctx, width, height, view) {
  const { objective } = view;
  if (!objective) return;
  let x, y, offscreen = false;
  if (objective.screen && objective.screen.x > 30 && objective.screen.x < width - 30
      && objective.screen.y > 30 && objective.screen.y < height - 30) {
    x = objective.screen.x; y = objective.screen.y;
  } else {
    // Clamp to a screen edge using relative bearing so the pilot can turn to it.
    const rel = objective.relativeBearing ?? 0;
    x = clamp(width / 2 + Math.sin(rel) * width * 0.44, 54, width - 54);
    y = clamp(height * 0.42 - Math.cos(rel) * 40, 90, height - 150);
    offscreen = true;
  }
  const pulse = 1 + Math.sin(view.time * 4.2) * 0.10;
  const size = 17 * pulse;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = ACCENT; ctx.lineWidth = 3;
  ctx.shadowColor = ACCENT; ctx.shadowBlur = 14;
  ctx.strokeRect(-size / 1.6, -size / 1.6, size * 1.25, size * 1.25);
  ctx.restore();
  ctx.fillStyle = ACCENT;
  ctx.beginPath(); ctx.arc(x, y, 3.4, 0, Math.PI * 2); ctx.fill();
  if (offscreen) {
    const rel = objective.relativeBearing ?? 0;
    text(ctx, rel > 0 ? '›' : '‹', x + (rel > 0 ? 30 : -30), y, { size: 30, align: 'center', colour: ACCENT, weight: 800 });
  }
  text(ctx, objective.label, x, y + 34, { size: 14, align: 'center', colour: '#eafff5', weight: 800 });
  if (objective.distance !== undefined) {
    text(ctx, objective.distance >= 1000
      ? `${(objective.distance / 1000).toFixed(1)} km`
      : `${Math.round(objective.distance)} m`,
    x, y + 53, { size: 13, align: 'center', colour: DIM });
  }
}

function drawWarnings(ctx, width, view) {
  const warnings = view.warnings ?? [];
  warnings.forEach((warning, i) => {
    const flash = Math.sin(view.time * 7) > -0.25;
    const y = 104 + i * 40;
    const w = 250;
    ctx.fillStyle = flash ? 'rgba(150,24,18,0.82)' : 'rgba(90,16,12,0.72)';
    ctx.strokeStyle = RED; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.rect(width / 2 - w / 2, y - 16, w, 32); ctx.fill(); ctx.stroke();
    text(ctx, warning, width / 2, y + 1, { size: 17, align: 'center', colour: '#ffe9e4', weight: 900 });
  });
}

function drawCockpitPanel(ctx, width, height, view) {
  const { state } = view;
  const panelTop = height * 0.665;
  const gradient = ctx.createLinearGradient(0, panelTop, 0, height);
  gradient.addColorStop(0, '#23263c');
  gradient.addColorStop(0.12, '#171a2c');
  gradient.addColorStop(1, '#0c0e1c');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, panelTop + 46);
  ctx.quadraticCurveTo(width * 0.5, panelTop - 34, width, panelTop + 46);
  ctx.lineTo(width, height);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  // Panel screws and a warm instrument backlight wash.
  ctx.fillStyle = 'rgba(255,190,110,0.07)';
  ctx.fillRect(0, panelTop + 30, width, height - panelTop);

  const gaugeY = panelTop + (height - panelTop) * 0.56;
  const knots = state.speed * 1.944;
  const feet = Math.max(0, state.position[1] * 3.281);
  drawDial(ctx, width * 0.185, gaugeY, 74, 'AIRSPEED', knots, 0, 220, 'kt', RED);
  drawAttitude(ctx, width * 0.5, gaugeY - 4, 88, state.pitch, state.roll);
  drawDial(ctx, width * 0.815, gaugeY, 74, 'ALTITUDE', feet % 1000, 0, 1000, 'ft', null,
    `${Math.floor(feet / 1000)}k`);
  // Heading bug under the attitude ball, RPM and systems either side.
  text(ctx, `HDG ${String(Math.round(headingDegrees(-state.yaw))).padStart(3, '0')}°`,
    width * 0.5, height - 26, { size: 17, align: 'center', colour: GOLD, weight: 800 });
  drawBar(ctx, width * 0.265, height - 62, 86, 'THR', state.throttle, GOLD,
    `${Math.round(state.throttle * 100)}%`);
  drawBar(ctx, width * 0.265, height - 34, 86, 'FUEL', state.fuel / 100,
    state.fuel < 18 ? RED : ACCENT, `${Math.round(state.fuel)}%`);
  drawBar(ctx, width * 0.595, height - 62, 86, 'HULL', 1 - state.damage / 100,
    state.damage > 55 ? RED : ACCENT, `${Math.round(100 - state.damage)}%`);
  const gearColour = state.gearTransit > 0.95 ? '#52ff8c' : state.gearTransit < 0.05 ? DIM : GOLD;
  text(ctx, 'GEAR', width * 0.595, height - 34, { size: 11, colour: DIM, weight: 800 });
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = gearColour;
    ctx.shadowColor = gearColour; ctx.shadowBlur = 9;
    ctx.beginPath(); ctx.arc(width * 0.595 + 66 + i * 26, height - 34, 7, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  text(ctx, `FLAP ${state.flaps === 0 ? 'UP' : state.flaps < 1 ? 'T/O' : 'FULL'}`,
    width * 0.045, height - 34, { size: 13, colour: INK, weight: 800 });
  text(ctx, `VS ${state.verticalSpeed >= 0 ? '+' : ''}${Math.round(state.verticalSpeed * 197)} fpm`,
    width * 0.885, height - 34, { size: 13, colour: INK, weight: 800 });
}

function drawDial(ctx, cx, cy, radius, label, value, min, max, unit, dangerColour, centreText = null) {
  ctx.fillStyle = '#10142a';
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.65)'; ctx.lineWidth = 2.4; ctx.stroke();
  const startAngle = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  for (let i = 0; i <= 10; i++) {
    const fraction = i / 10;
    const angle = startAngle + fraction * sweep;
    const tickValue = min + fraction * (max - min);
    const inner = radius - (i % 2 === 0 ? 17 : 11);
    ctx.strokeStyle = dangerColour && tickValue < 52 && label === 'AIRSPEED' ? dangerColour : INK;
    ctx.lineWidth = i % 2 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * (radius - 5), cy + Math.sin(angle) * (radius - 5));
    ctx.stroke();
    if (i % 2 === 0) {
      text(ctx, String(Math.round(tickValue)), cx + Math.cos(angle) * (radius - 30),
        cy + Math.sin(angle) * (radius - 30), { size: 13, align: 'center', colour: INK });
    }
  }
  const needleAngle = startAngle + clamp((value - min) / (max - min), 0, 1) * sweep;
  ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.shadowColor = GOLD; ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(needleAngle) * 12, cy - Math.sin(needleAngle) * 12);
  ctx.lineTo(cx + Math.cos(needleAngle) * (radius - 14), cy + Math.sin(needleAngle) * (radius - 14));
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
  text(ctx, label, cx, cy + radius * 0.48, { size: 11, align: 'center', colour: DIM, weight: 800 });
  if (centreText) text(ctx, centreText, cx, cy + radius * 0.72, { size: 15, align: 'center', colour: GOLD, weight: 800 });
  else text(ctx, unit, cx, cy + radius * 0.72, { size: 12, align: 'center', colour: DIM });
}

// Main entry: view = { state, missionTitle, objectiveText, objective,
// rings, elapsed, warnings, cameraMode, time, glideSlope }
export function drawHud(ctx, width, height, view) {
  const { state } = view;
  ctx.clearRect(0, 0, width, height);
  const knots = state.speed * 1.944;
  const feet = Math.max(0, state.position[1] * 3.281);
  const heading = headingDegrees(-state.yaw);

  drawCompass(ctx, width / 2, 18, heading);

  // Mission card, top-left.
  roundedPanel(ctx, 18, 18, 292, 74, 14);
  text(ctx, view.missionTitle.toUpperCase(), 36, 42, { size: 17, colour: GOLD, weight: 900 });
  text(ctx, view.objectiveText, 36, 68, { size: 14.5, colour: INK, weight: 600 });
  // Timer / score card, top-right.
  roundedPanel(ctx, width - 178, 18, 160, 74, 14);
  text(ctx, view.elapsed !== null && view.elapsed !== undefined ? formatClock(view.elapsed) : '—:——',
    width - 98, 44, { size: 27, align: 'center', weight: 900 });
  text(ctx, view.timerLabel ?? 'MISSION TIME', width - 98, 72,
    { size: 10.5, align: 'center', colour: DIM, weight: 800 });

  if (view.cameraMode === 'cockpit') {
    drawCockpitPanel(ctx, width, height, view);
  } else {
    const tapeH = Math.min(330, height * 0.46);
    const tapeY = height / 2 - tapeH / 2;
    drawTape(ctx, 22, tapeY, 96, tapeH, knots, 10, (v) => String(Math.round(v)), 'KNOTS', 52);
    drawTape(ctx, width - 118, tapeY, 96, tapeH, feet, 100,
      (v) => String(Math.round(v)), 'FEET');
    text(ctx, `VS ${state.verticalSpeed >= 0 ? '+' : ''}${Math.round(state.verticalSpeed * 197)}`,
      width - 70, tapeY + tapeH + 24, { size: 14, align: 'center', colour: INK, weight: 800 });
    // Bottom-centre cluster: attitude ball plus systems bars.
    drawAttitude(ctx, width / 2, height - 92, 62, state.pitch, state.roll);
    roundedPanel(ctx, width / 2 - 330, height - 118, 196, 96, 14);
    drawBar(ctx, width / 2 - 314, height - 92, 92, 'THR', state.throttle, GOLD,
      `${Math.round(state.throttle * 100)}%`);
    drawBar(ctx, width / 2 - 314, height - 64, 92, 'FUEL', state.fuel / 100,
      state.fuel < 18 ? RED : ACCENT, `${Math.round(state.fuel)}%`);
    drawBar(ctx, width / 2 - 314, height - 36, 92, 'HULL', 1 - state.damage / 100,
      state.damage > 55 ? RED : ACCENT, `${Math.round(100 - state.damage)}%`);
    roundedPanel(ctx, width / 2 + 134, height - 118, 196, 96, 14);
    text(ctx, `HDG ${String(Math.round(heading)).padStart(3, '0')}°`, width / 2 + 152, height - 94,
      { size: 17, colour: GOLD, weight: 900 });
    text(ctx, `GEAR ${state.gearTransit > 0.95 ? 'DOWN ●●●' : state.gearTransit < 0.05 ? 'UP' : 'MOVING'}`,
      width / 2 + 152, height - 66, { size: 14, colour: state.gearDown ? ACCENT : DIM, weight: 800 });
    text(ctx, `FLAPS ${state.flaps === 0 ? 'UP' : state.flaps < 1 ? 'TAKEOFF' : 'FULL'} · G ${state.gForce.toFixed(1)}`,
      width / 2 + 152, height - 38, { size: 14, colour: INK, weight: 700 });
    drawMinimap(ctx, width - 104, height - 104, 78, view);
  }

  // Flight-path marker at screen centre in chase view.
  if (view.cameraMode !== 'cockpit') {
    ctx.strokeStyle = 'rgba(255,238,196,0.9)'; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 13, 0, Math.PI * 2);
    ctx.moveTo(width / 2 - 30, height / 2); ctx.lineTo(width / 2 - 15, height / 2);
    ctx.moveTo(width / 2 + 15, height / 2); ctx.lineTo(width / 2 + 30, height / 2);
    ctx.moveTo(width / 2, height / 2 - 15); ctx.lineTo(width / 2, height / 2 - 26);
    ctx.stroke();
  }

  // Glide-slope diamonds on final approach.
  if (view.glideSlope !== null && view.glideSlope !== undefined) {
    const gx = width / 2 + 150, gy = height / 2;
    text(ctx, 'G/S', gx, gy - 92, { size: 12, align: 'center', colour: DIM, weight: 800 });
    for (let i = -2; i <= 2; i++) {
      ctx.strokeStyle = DIM; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(gx, gy + i * 34, 5, 0, Math.PI * 2); ctx.stroke();
    }
    const markerY = gy + clamp(-view.glideSlope, -2.2, 2.2) * 34;
    ctx.fillStyle = ACCENT;
    ctx.save(); ctx.translate(gx, markerY); ctx.rotate(Math.PI / 4);
    ctx.fillRect(-8, -8, 16, 16); ctx.restore();
    const localiserX = width / 2 + clamp(view.localiser ?? 0, -2.2, 2.2) * 44;
    for (let i = -2; i <= 2; i++) {
      ctx.strokeStyle = DIM;
      ctx.beginPath(); ctx.arc(width / 2 + i * 44, height / 2 + 118, 5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = ACCENT;
    ctx.save(); ctx.translate(localiserX, height / 2 + 118); ctx.rotate(Math.PI / 4);
    ctx.fillRect(-8, -8, 16, 16); ctx.restore();
  }

  drawObjectiveMarker(ctx, width, height, view);
  drawWarnings(ctx, width, view);
}
