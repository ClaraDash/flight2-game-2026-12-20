// Lit instruments and guidance: compass tape, altitude / airspeed /
// heading readouts, round gauges, the tow-alignment meter that turns
// green over the drop zone, approach guidance and a small radar.

import { clamp, angleWrap } from './rng.js';
import { DEG, levelWind } from './levels.js';
import { terrainHeight } from './world.js';

export const SLOGAN = 'YOUR RUNWAY IS ON A TOW CABLE BEHIND YOU';
export const SLOGAN_SUB = 'Swing it into the wind · drop it · land on the runway you towed';

function panel(ctx, x, y, w, h, radius = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = 'rgba(8,18,30,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,255,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function readout(ctx, x, y, label, value, unit, color = '#eaf6ff') {
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(160,210,240,0.9)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(label, x, y);
  ctx.fillStyle = color;
  ctx.font = '800 27px ui-monospace, Menlo, monospace';
  ctx.fillText(value, x, y + 29);
  const w = ctx.measureText(value).width;
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(190,225,250,0.85)';
  ctx.fillText(unit, x + w + 5, y + 29);
}

function bar(ctx, x, y, w, frac, color) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, 9, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(4, w * clamp(frac, 0, 1)), 9, 4);
  ctx.fillStyle = color;
  ctx.fill();
}

export function drawCompassTape(ctx, state, width) {
  const cx = width / 2;
  const tapeW = Math.min(520, width * 0.46);
  panel(ctx, cx - tapeW / 2, 14, tapeW, 52, 10);
  const hdgDeg = ((state.heading / DEG) % 360 + 360) % 360;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - tapeW / 2 + 4, 16, tapeW - 8, 48, 8);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -75; d <= 75; d += 5) {
    const deg = ((Math.round((hdgDeg + d) / 5) * 5) % 360 + 360) % 360;
    const offset = angleWrap((deg - hdgDeg) * DEG) / DEG;
    const x = cx + offset * 3.1;
    if (x < cx - tapeW / 2 + 8 || x > cx + tapeW / 2 - 8) continue;
    const major = deg % 30 === 0;
    ctx.beginPath();
    ctx.moveTo(x, 52);
    ctx.lineTo(x, major ? 40 : 46);
    ctx.strokeStyle = major ? '#cfeaff' : 'rgba(180,220,250,0.55)';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W'
        : String(deg / 10).padStart(2, '0');
      ctx.fillStyle = deg === 0 ? '#ffd65a' : '#eaf6ff';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.fillText(label, x, 36);
    }
  }
  // Beacon and runway bugs on the tape.
  const bugs = [
    { x: state.level.beacon.x, y: state.level.beacon.y, color: '#ffd65a', label: '◆' },
  ];
  if (state.runway && state.phase !== 'tow') {
    bugs.push({ x: state.runway.x, y: state.runway.y, color: '#6ef2ff', label: '▬' });
  }
  for (const bug of bugs) {
    const bearing = Math.atan2(bug.x - state.x, bug.y - state.y);
    const offset = angleWrap(bearing - state.heading) / DEG;
    if (Math.abs(offset) > 78) continue;
    ctx.fillStyle = bug.color;
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(bug.label, cx + offset * 3.1, 62);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(cx - 9, 14);
  ctx.lineTo(cx + 9, 14);
  ctx.lineTo(cx, 26);
  ctx.closePath();
  ctx.fillStyle = '#ffd65a';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0a1626';
  ctx.font = '800 13px ui-monospace, Menlo, monospace';
  const hdgText = `HDG ${String(Math.round(hdgDeg)).padStart(3, '0')}°`;
  const tw = ctx.measureText(hdgText).width + 18;
  ctx.beginPath();
  ctx.roundRect(cx - tw / 2, 58, tw, 21, 6);
  ctx.fillStyle = '#ffd65a';
  ctx.fill();
  ctx.fillStyle = '#0a1626';
  ctx.fillText(hdgText, cx, 73);
}

export function drawMechanismBanner(ctx, width) {
  const w = Math.min(684, width * 0.72);
  const x = width / 2 - w / 2;
  ctx.beginPath();
  ctx.roundRect(x, 88, w, 52, 12);
  ctx.fillStyle = 'rgba(7,22,38,0.66)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,90,0.65)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 19.5px system-ui, sans-serif';
  ctx.fillText(SLOGAN, width / 2, 114);
  ctx.fillStyle = 'rgba(230,245,255,0.92)';
  ctx.font = '600 13.5px system-ui, sans-serif';
  ctx.fillText(SLOGAN_SUB, width / 2, 133);
}

function drawGauge(ctx, cx, cy, radius, label, valueText, frac, color) {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#0b1828';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,255,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,214,90,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = radius - (i % 5 === 0 ? 13 : 9);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (radius - 4), cy + Math.sin(a) * (radius - 4));
    ctx.strokeStyle = i % 5 === 0 ? '#eaf6ff' : 'rgba(190,225,250,0.6)';
    ctx.lineWidth = i % 5 === 0 ? 2 : 1.2;
    ctx.stroke();
  }
  const needleA = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(needleA) * 8, cy - Math.sin(needleA) * 8);
  ctx.lineTo(cx + Math.cos(needleA) * (radius - 12), cy + Math.sin(needleA) * (radius - 12));
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#eaf6ff';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(170,220,250,0.95)';
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.fillText(label, cx, cy - radius + 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 15px ui-monospace, Menlo, monospace';
  ctx.fillText(valueText, cx, cy + radius - 5);
}

export function drawInstrumentPanel(ctx, state, width, height, time) {
  const panelH = 118;
  const y = height - panelH;
  const grad = ctx.createLinearGradient(0, y, 0, height);
  grad.addColorStop(0, 'rgba(10,20,34,0.88)');
  grad.addColorStop(1, 'rgba(5,12,22,0.96)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y, width, panelH);
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(width, y);
  ctx.strokeStyle = 'rgba(140,220,255,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const speedKmh = Math.round(state.speed * 3.6);
  drawGauge(ctx, 86, y + 58, 50, 'ALTITUDE m', String(Math.round(state.alt)), state.alt / 700, '#6ef2ff');
  drawGauge(ctx, 208, y + 58, 50, 'AIRSPEED km/h', String(speedKmh), speedKmh / 240, '#ffd65a');
  drawGauge(ctx, width - 86, y + 58, 50, 'VERT m/s',
    (state.climbRate >= 0 ? '+' : '') + state.climbRate.toFixed(1),
    (state.climbRate + 12) / 24, state.climbRate < -6 ? '#ff6b5e' : '#7dff9a');
  drawGauge(ctx, width - 208, y + 58, 50, 'FUEL', String(Math.round(state.fuel)),
    state.fuel / 100, state.fuel < 18 ? '#ff6b5e' : '#ffb35e');

  // Centre: the alignment meter while towing, approach guidance after.
  const meterW = Math.min(560, width - 560);
  const meterX = width / 2 - meterW / 2;
  ctx.textAlign = 'center';
  if (state.phase === 'tow') {
    const align = state.alignment;
    ctx.fillStyle = align >= 78 ? '#7dff9a' : '#eaf6ff';
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText(align >= 78 ? 'TOW ALIGNMENT — RELEASE NOW (SPACE)' : 'TOW ALIGNMENT — SWING THE STRIP INTO THE WIND', width / 2, y + 30);
    const barY = y + 42;
    ctx.beginPath();
    ctx.roundRect(meterX, barY, meterW, 24, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.fill();
    const fillGrad = ctx.createLinearGradient(meterX, 0, meterX + meterW, 0);
    fillGrad.addColorStop(0, '#ff5545');
    fillGrad.addColorStop(0.55, '#ffb35e');
    fillGrad.addColorStop(0.8, '#ffe27a');
    fillGrad.addColorStop(1, '#51ff8a');
    ctx.beginPath();
    ctx.roundRect(meterX + 2, barY + 2, Math.max(8, (meterW - 4) * clamp(align / 100, 0, 1)), 20, 6);
    ctx.fillStyle = fillGrad;
    ctx.fill();
    // Release threshold tick.
    const tickX = meterX + meterW * 0.78;
    ctx.beginPath();
    ctx.moveTo(tickX, barY - 5);
    ctx.lineTo(tickX, barY + 29);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#0a1626';
    ctx.font = '900 17px ui-monospace, Menlo, monospace';
    ctx.fillText(`${Math.round(align)}%`, meterX + Math.max(34, (meterW - 4) * clamp(align / 100, 0, 1) - 30), barY + 18);
    const parts = state.alignmentParts || {};
    ctx.fillStyle = 'rgba(205,235,255,0.92)';
    ctx.font = '700 12.5px system-ui, sans-serif';
    ctx.fillText(
      `POSITION ${Math.round((parts.position || 0) * 100)}%   ·   INTO WIND ${Math.round((parts.heading || 0) * 100)}%   ·   CALM SWING ${Math.round((parts.calm || 0) * 100)}%   ·   DROP ALT ${Math.round((parts.altitude || 0) * 100)}%`,
      width / 2, y + 88);
    ctx.fillStyle = 'rgba(170,215,245,0.8)';
    ctx.font = '600 11.5px system-ui, sans-serif';
    ctx.fillText('A/D bank to swing it · W/S pitch · Shift/C throttle · Space release', width / 2, y + 106);
  } else if (state.runway) {
    const dist = Math.hypot(state.x - state.runway.x, state.y - state.runway.y);
    const heightAbove = state.alt - state.runway.alt;
    ctx.fillStyle = '#6ef2ff';
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText(state.phase === 'rollout' ? 'ON YOUR RUNWAY — ROLL IT OUT' : 'RUNWAY ANCHORED — TURN BACK AND LAND ON IT', width / 2, y + 30);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = '800 24px ui-monospace, Menlo, monospace';
    ctx.fillText(`STRIP ${Math.round(dist)} m   ·   ${heightAbove >= 0 ? '+' : ''}${Math.round(heightAbove)} m   ·   ANCHOR ${Math.round(state.anchorQuality)}%`, width / 2, y + 64);
    const glide = clamp(1 - Math.abs(heightAbove - dist * 0.082) / 90, 0, 1);
    bar(ctx, meterX, y + 76, meterW, glide, glide > 0.7 ? '#51ff8a' : '#ffb35e');
    ctx.fillStyle = 'rgba(205,235,255,0.92)';
    ctx.font = '700 12.5px system-ui, sans-serif';
    ctx.fillText('GLIDE PATH — land near 110 km/h, sink under 5 m/s · T re-tows the strip if the drop was crooked', width / 2, y + 104);
  }
  void time;
}

export function drawSideReadouts(ctx, state, width) {
  const ground = terrainHeight(state.level, state.x, state.y);
  panel(ctx, 16, 156, 196, 150);
  readout(ctx, 32, 184, 'ALTITUDE', String(Math.round(state.alt)), 'm');
  readout(ctx, 32, 232, 'ABOVE GROUND', String(Math.max(0, Math.round(state.alt - ground))), 'm',
    state.alt - ground < 70 ? '#ffb35e' : '#eaf6ff');
  ctx.fillStyle = 'rgba(160,210,240,0.9)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`VERT SPEED  ${state.climbRate >= 0 ? '+' : ''}${state.climbRate.toFixed(1)} m/s`, 32, 292);

  panel(ctx, width - 212, 156, 196, 150);
  readout(ctx, width - 196, 184, 'AIRSPEED', String(Math.round(state.speed * 3.6)), 'km/h',
    state.speed < 19 ? '#ff6b5e' : '#eaf6ff');
  ctx.fillStyle = 'rgba(160,210,240,0.9)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(`THROTTLE ${Math.round(state.throttle * 100)}%`, width - 196, 232);
  bar(ctx, width - 196, 240, 164, state.throttle, '#ffd65a');
  ctx.fillText(`FUEL ${Math.round(state.fuel)} · HULL ${Math.round(state.hull)}`, width - 196, 272);
  bar(ctx, width - 196, 280, 164, state.fuel / 100, state.fuel < 18 ? '#ff6b5e' : '#ffb35e');
}

export function drawObjectiveChip(ctx, state) {
  const level = state.level;
  panel(ctx, 16, 16, 282, 122);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText(level.name.toUpperCase(), 32, 44);
  ctx.fillStyle = 'rgba(220,242,255,0.92)';
  ctx.font = '600 13px system-ui, sans-serif';
  const objective = state.phase === 'tow'
    ? 'Tow the strip to the gold ring,\nswing it into the wind, release.'
    : state.phase === 'anchored'
      ? 'Your runway is floating out there.\nTurn back and land on it.'
      : 'Roll out and stop on your strip.';
  objective.split('\n').forEach((line, i) => ctx.fillText(line, 32, 68 + i * 18));
  const wind = levelWind(level);
  ctx.fillStyle = 'rgba(170,220,250,0.9)';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(`WIND ${String(level.windFromDeg).padStart(3, '0')}° / ${wind.speed} m/s · TIME ${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')} / PAR ${Math.floor(level.parTime / 60)}:${String(level.parTime % 60).padStart(2, '0')}`, 32, 124);
}

export function drawRadar(ctx, state, width) {
  const cx = width - 108;
  const cy = 384;
  const radius = 82;
  const range = 2800;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8,18,30,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,255,0.5)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.55, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(140,220,255,0.22)';
  ctx.stroke();
  const plot = (x, y) => {
    const dx = x - state.x;
    const dy = y - state.y;
    const fwd = dx * Math.sin(state.heading) + dy * Math.cos(state.heading);
    const side = dx * Math.cos(state.heading) - dy * Math.sin(state.heading);
    const px = cx + clamp(side / range, -1, 1) * radius;
    const py = cy - clamp(fwd / range, -1, 1) * radius;
    return { x: px, y: py };
  };
  // Beacon, runway strip, wind arrow, own ship.
  const beacon = plot(state.level.beacon.x, state.level.beacon.y);
  ctx.beginPath();
  ctx.arc(beacon.x, beacon.y, 7, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffd65a';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  if (state.runway) {
    const r = state.runway;
    const f = { x: Math.sin(r.heading), y: Math.cos(r.heading) };
    const a = plot(r.x - f.x * 165, r.y - f.y * 165);
    const b = plot(r.x + f.x * 165, r.y + f.y * 165);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = state.phase === 'tow' ? '#6ef2ff' : '#51ff8a';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.lineCap = 'butt';
    if (state.phase === 'tow') {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo((a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.strokeStyle = 'rgba(255,214,90,0.8)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  const wind = levelWind(state.level);
  const windRel = angleWrap(Math.atan2(wind.x, wind.y) - state.heading);
  ctx.beginPath();
  ctx.moveTo(cx - Math.sin(windRel) * 58, cy + Math.cos(windRel) * 58);
  ctx.lineTo(cx - Math.sin(windRel) * 34, cy + Math.cos(windRel) * 34);
  ctx.strokeStyle = 'rgba(160,220,255,0.9)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - 10);
  ctx.lineTo(cx - 7, cy + 8);
  ctx.lineTo(cx + 7, cy + 8);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(190,230,255,0.9)';
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.fillText('TOW RADAR', cx, cy - radius + 17);
}

export function drawWarnings(ctx, state, width, height, time) {
  ctx.textAlign = 'center';
  if (state.warning && Math.sin(time * 6) > -0.35) {
    const danger = state.warning.startsWith('STALL') || state.warning.startsWith('FUEL EMPTY');
    ctx.font = '900 23px system-ui, sans-serif';
    const w = ctx.measureText(state.warning).width + 44;
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, 152, w, 40, 10);
    ctx.fillStyle = danger ? 'rgba(120,18,12,0.82)' : 'rgba(10,40,26,0.82)';
    ctx.fill();
    ctx.strokeStyle = danger ? '#ff7a6e' : '#51ff8a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(state.warning, width / 2, 180);
  }
  if (state.message && state.messageTime > 0) {
    ctx.font = '800 17px system-ui, sans-serif';
    const w = ctx.measureText(state.message).width + 40;
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, 150, w, 38, 10);
    ctx.fillStyle = 'rgba(8,22,38,0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,90,0.7)';
    ctx.stroke();
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(state.message, width / 2, 175);
  }
}

export function drawFlightHud(ctx, state, width, height, time, showBanner) {
  drawObjectiveChip(ctx, state);
  drawCompassTape(ctx, state, width);
  if (showBanner) drawMechanismBanner(ctx, width);
  drawSideReadouts(ctx, state, width);
  drawRadar(ctx, state, width);
  drawWarnings(ctx, state, width, height, time);
  drawInstrumentPanel(ctx, state, width, height, time);
}
