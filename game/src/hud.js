// Lit instruments and guidance, slimmed for the chase view: a compact
// compass tape with HDG pill, one mechanism line, a small mission chip,
// a pocket radar, and a thin instrument bar whose round gauges carry
// ALTITUDE / AIRSPEED / VERT / FUEL around the tow-alignment meter.
// The terrain, the tug and the swinging strip own the middle of the
// screen; nothing here repeats what the tow coach already says.

import { clamp, angleWrap } from './rng.js';
import { DEG, levelWind } from './levels.js';

export const SLOGAN = 'YOUR RUNWAY IS ON A TOW CABLE BEHIND YOU';
export const SLOGAN_SUB = 'Swing it into the wind · drop it · land on the runway you towed';

function panel(ctx, x, y, w, h, radius = 12, alpha = 0.58) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = `rgba(8,18,30,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,255,0.38)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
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
  const tapeW = Math.min(440, width * 0.4);
  panel(ctx, cx - tapeW / 2, 12, tapeW, 42, 10, 0.66);
  const hdgDeg = ((state.heading / DEG) % 360 + 360) % 360;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cx - tapeW / 2 + 4, 14, tapeW - 8, 38, 8);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -75; d <= 75; d += 5) {
    const deg = ((Math.round((hdgDeg + d) / 5) * 5) % 360 + 360) % 360;
    const offset = angleWrap((deg - hdgDeg) * DEG) / DEG;
    const x = cx + offset * 2.9;
    if (x < cx - tapeW / 2 + 8 || x > cx + tapeW / 2 - 8) continue;
    const major = deg % 30 === 0;
    ctx.beginPath();
    ctx.moveTo(x, 46);
    ctx.lineTo(x, major ? 36 : 41);
    ctx.strokeStyle = major ? '#cfeaff' : 'rgba(180,220,250,0.55)';
    ctx.lineWidth = major ? 2 : 1.2;
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W'
        : String(deg / 10).padStart(2, '0');
      ctx.fillStyle = deg === 0 ? '#ffd65a' : '#eaf6ff';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.fillText(label, x, 31);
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
    if (Math.abs(offset) > 72) continue;
    ctx.fillStyle = bug.color;
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText(bug.label, cx + offset * 2.9, 52);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(cx - 8, 12);
  ctx.lineTo(cx + 8, 12);
  ctx.lineTo(cx, 23);
  ctx.closePath();
  ctx.fillStyle = '#ffd65a';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.font = '800 13px ui-monospace, Menlo, monospace';
  const hdgText = `HDG ${String(Math.round(hdgDeg)).padStart(3, '0')}°`;
  const tw = ctx.measureText(hdgText).width + 18;
  ctx.beginPath();
  ctx.roundRect(cx - tw / 2, 50, tw, 20, 6);
  ctx.fillStyle = '#ffd65a';
  ctx.fill();
  ctx.fillStyle = '#0a1626';
  ctx.fillText(hdgText, cx, 64);
}

// One slim mechanism line under the compass — the whole game in a
// sentence, without a second banner card eating the sky.
export function drawMechanismBanner(ctx, width) {
  const w = Math.min(648, width * 0.55);
  const x = width / 2 - w / 2;
  ctx.beginPath();
  ctx.roundRect(x, 78, w, 34, 17);
  ctx.fillStyle = 'rgba(7,22,38,0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,90,0.55)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = '900 15px system-ui, sans-serif';
  const main = SLOGAN;
  const sub = '  — swing it · drop it · land on it';
  const mainW = ctx.measureText(main).width;
  ctx.font = '600 12px system-ui, sans-serif';
  const subW = ctx.measureText(sub).width;
  const startX = width / 2 - (mainW + subW) / 2;
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText(main, startX, 100);
  ctx.fillStyle = 'rgba(230,245,255,0.92)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText(sub, startX + mainW, 100);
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
  ctx.arc(cx, cy, radius - 4, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,214,90,0.35)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = radius - (i % 5 === 0 ? 11 : 8);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (radius - 3.5), cy + Math.sin(a) * (radius - 3.5));
    ctx.strokeStyle = i % 5 === 0 ? '#eaf6ff' : 'rgba(190,225,250,0.6)';
    ctx.lineWidth = i % 5 === 0 ? 1.8 : 1.1;
    ctx.stroke();
  }
  const needleA = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(needleA) * 7, cy - Math.sin(needleA) * 7);
  ctx.lineTo(cx + Math.cos(needleA) * (radius - 10), cy + Math.sin(needleA) * (radius - 10));
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
  ctx.fillStyle = '#eaf6ff';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(170,220,250,0.95)';
  ctx.font = '800 8px system-ui, sans-serif';
  ctx.fillText(label, cx, cy - radius + 15);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 16px ui-monospace, Menlo, monospace';
  ctx.fillText(valueText, cx, cy + radius - 4);
}

export function drawInstrumentPanel(ctx, state, width, height, time) {
  const panelH = 92;
  const y = height - panelH;
  const grad = ctx.createLinearGradient(0, y, 0, height);
  grad.addColorStop(0, 'rgba(10,20,34,0.86)');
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
  drawGauge(ctx, 62, y + 46, 38, 'ALTITUDE m', String(Math.round(state.alt)), state.alt / 700, '#6ef2ff');
  drawGauge(ctx, 148, y + 46, 38, 'AIRSPEED km/h', String(speedKmh), speedKmh / 240,
    state.speed < 19 ? '#ff6b5e' : '#ffd65a');
  drawGauge(ctx, width - 62, y + 46, 38, 'VERT m/s',
    (state.climbRate >= 0 ? '+' : '') + state.climbRate.toFixed(1),
    (state.climbRate + 12) / 24, state.climbRate < -6 ? '#ff6b5e' : '#7dff9a');
  drawGauge(ctx, width - 148, y + 46, 38, 'FUEL', String(Math.round(state.fuel)),
    state.fuel / 100, state.fuel < 18 ? '#ff6b5e' : '#ffb35e');

  // Centre: the alignment meter while towing, approach guidance after.
  const meterW = Math.min(560, width - 430);
  const meterX = width / 2 - meterW / 2;
  ctx.textAlign = 'center';
  if (state.phase === 'tow') {
    const align = state.alignment;
    ctx.fillStyle = align >= 78 ? '#7dff9a' : '#eaf6ff';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.fillText(align >= 78 ? 'TOW ALIGNMENT — RELEASE NOW (SPACE)' : 'TOW ALIGNMENT — SWING THE STRIP INTO THE WIND', width / 2, y + 24);
    const barY = y + 32;
    ctx.beginPath();
    ctx.roundRect(meterX, barY, meterW, 21, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.fill();
    const fillGrad = ctx.createLinearGradient(meterX, 0, meterX + meterW, 0);
    fillGrad.addColorStop(0, '#ff5545');
    fillGrad.addColorStop(0.55, '#ffb35e');
    fillGrad.addColorStop(0.8, '#ffe27a');
    fillGrad.addColorStop(1, '#51ff8a');
    ctx.beginPath();
    ctx.roundRect(meterX + 2, barY + 2, Math.max(8, (meterW - 4) * clamp(align / 100, 0, 1)), 17, 6);
    ctx.fillStyle = fillGrad;
    ctx.fill();
    // Release threshold tick.
    const tickX = meterX + meterW * 0.78;
    ctx.beginPath();
    ctx.moveTo(tickX, barY - 4);
    ctx.lineTo(tickX, barY + 25);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#0a1626';
    ctx.font = '900 15px ui-monospace, Menlo, monospace';
    ctx.fillText(`${Math.round(align)}%`, meterX + Math.max(32, (meterW - 4) * clamp(align / 100, 0, 1) - 28), barY + 16);
    const parts = state.alignmentParts || {};
    ctx.fillStyle = 'rgba(205,235,255,0.92)';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(
      `POSITION ${Math.round((parts.position || 0) * 100)}%  ·  INTO WIND ${Math.round((parts.heading || 0) * 100)}%  ·  CALM SWING ${Math.round((parts.calm || 0) * 100)}%  ·  DROP ALT ${Math.round((parts.altitude || 0) * 100)}%  ·  THR ${Math.round(state.throttle * 100)}%`,
      width / 2, y + 68);
    ctx.fillStyle = 'rgba(170,215,245,0.8)';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText('A/D bank to swing it · W/S pitch · Shift/C throttle · Space release', width / 2, y + 84);
  } else if (state.runway) {
    const dist = Math.hypot(state.x - state.runway.x, state.y - state.runway.y);
    const heightAbove = state.alt - state.runway.alt;
    ctx.fillStyle = '#6ef2ff';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.fillText(state.phase === 'rollout' ? 'ON YOUR RUNWAY — ROLL IT OUT' : 'RUNWAY ANCHORED — TURN BACK AND LAND ON IT', width / 2, y + 24);
    ctx.fillStyle = '#eaf6ff';
    ctx.font = '800 23px ui-monospace, Menlo, monospace';
    ctx.fillText(`STRIP ${Math.round(dist)} m   ·   ${heightAbove >= 0 ? '+' : ''}${Math.round(heightAbove)} m   ·   ANCHOR ${Math.round(state.anchorQuality)}%`, width / 2, y + 52);
    const glide = clamp(1 - Math.abs(heightAbove - dist * 0.082) / 90, 0, 1);
    bar(ctx, meterX, y + 60, meterW, glide, glide > 0.7 ? '#51ff8a' : '#ffb35e');
    ctx.fillStyle = 'rgba(205,235,255,0.92)';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(`GLIDE PATH — land near 110 km/h, sink under 5 m/s · THR ${Math.round(state.throttle * 100)}% · T re-tows a crooked drop`, width / 2, y + 84);
  }
  void time;
}

// Compact mission chip, top-left: valley, one-line job, wind and clock.
// The coach card below it carries the live guidance, so this stays short.
export function drawObjectiveChip(ctx, state) {
  const level = state.level;
  panel(ctx, 16, 14, 256, 62, 12, 0.58);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.fillText(level.name.toUpperCase(), 30, 38);
  const wind = levelWind(level);
  ctx.fillStyle = 'rgba(205,235,255,0.92)';
  ctx.font = '600 11.5px system-ui, sans-serif';
  const job = state.phase === 'tow'
    ? 'Tow it to the gold ring · drop · land'
    : state.phase === 'anchored'
      ? 'Turn back — land on your strip'
      : 'Roll out and stop on your strip';
  ctx.fillText(job, 30, 55);
  ctx.fillStyle = 'rgba(170,220,250,0.88)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(`WIND ${String(level.windFromDeg).padStart(3, '0')}°/${wind.speed} m/s · ${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')} / PAR ${Math.floor(level.parTime / 60)}:${String(level.parTime % 60).padStart(2, '0')}`, 30, 70);
}

// Pocket radar under the pause button: beacon ring, the strip on its
// cable, wind arrow and own ship, without covering the valley.
export function drawRadar(ctx, state, width) {
  const cx = width - 82;
  const cy = 150;
  const radius = 56;
  const range = 2800;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8,18,30,0.58)';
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
    return {
      x: cx + clamp(side / range, -1, 1) * radius,
      y: cy - clamp(fwd / range, -1, 1) * radius,
    };
  };
  const beacon = plot(state.level.beacon.x, state.level.beacon.y);
  ctx.beginPath();
  ctx.arc(beacon.x, beacon.y, 6, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffd65a';
  ctx.lineWidth = 2.4;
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
    ctx.lineWidth = 4.4;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.lineCap = 'butt';
    if (state.phase === 'tow') {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo((a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.strokeStyle = 'rgba(255,214,90,0.8)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  const wind = levelWind(state.level);
  const windRel = angleWrap(Math.atan2(wind.x, wind.y) - state.heading);
  ctx.beginPath();
  ctx.moveTo(cx - Math.sin(windRel) * 42, cy + Math.cos(windRel) * 42);
  ctx.lineTo(cx - Math.sin(windRel) * 26, cy + Math.cos(windRel) * 26);
  ctx.strokeStyle = 'rgba(160,220,255,0.9)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - 9);
  ctx.lineTo(cx - 6, cy + 7);
  ctx.lineTo(cx + 6, cy + 7);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(190,230,255,0.9)';
  ctx.font = '800 9px system-ui, sans-serif';
  ctx.fillText('TOW RADAR', cx, cy - radius + 14);
}

export function drawWarnings(ctx, state, width, height, time) {
  ctx.textAlign = 'center';
  // Warnings outrank messages; both are one slim pill under the
  // mechanism line, and the coach already narrates the routine jobs.
  if (state.warning && Math.sin(time * 6) > -0.35) {
    const danger = state.warning.startsWith('STALL') || state.warning.startsWith('FUEL EMPTY');
    ctx.font = '900 17px system-ui, sans-serif';
    const w = ctx.measureText(state.warning).width + 40;
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, 120, w, 34, 10);
    ctx.fillStyle = danger ? 'rgba(120,18,12,0.85)' : 'rgba(10,40,26,0.85)';
    ctx.fill();
    ctx.strokeStyle = danger ? '#ff7a6e' : '#51ff8a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(state.warning, width / 2, 143);
  } else if (state.message && state.messageTime > 0) {
    ctx.font = '800 14px system-ui, sans-serif';
    const w = ctx.measureText(state.message).width + 36;
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, 120, w, 32, 10);
    ctx.fillStyle = 'rgba(8,22,38,0.8)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,90,0.65)';
    ctx.stroke();
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText(state.message, width / 2, 141);
  }
  void height;
}

export function drawFlightHud(ctx, state, width, height, time, showBanner) {
  drawObjectiveChip(ctx, state);
  drawCompassTape(ctx, state, width);
  if (showBanner) drawMechanismBanner(ctx, width);
  drawRadar(ctx, state, width);
  drawWarnings(ctx, state, width, height, time);
  drawInstrumentPanel(ctx, state, width, height, time);
}
