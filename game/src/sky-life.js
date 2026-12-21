// Living sky for Tow the Runway.
//
// The valleys should feel inhabited while you swing a runway around on a
// cable: bird flocks crossing the thermals, hot-air balloons drifting
// with the same wind you are fighting, a rival tug towing its own strip
// in the distance, windsock poles near the beacon, chimney smoke leaning
// downwind, and — on the night valley — fireflies over the meadow.
//
// Everything here is deterministic scenery: positions are pure functions
// of (level seed, time), so screenshot presets stay reproducible and the
// flight model never notices. Drawn as a screen-space layer between the
// terrain and the HUD; sizes scale with the viewport so the first
// screenshot stays dense without hiding the plane or the strip.

function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function seeded(seed, n) {
  // Small deterministic pseudo-random in [0, 1) from (seed, n).
  const x = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function wrap01(v) {
  return v - Math.floor(v);
}

// --- Bird flocks -------------------------------------------------------
// Each flock crosses the screen on a slow diagonal, birds in a loose V,
// wings flapping on a shared phase with per-bird offsets.
function drawBirdFlock(ctx, width, height, time, seed, flock) {
  const speed = 0.008 + seeded(seed, flock * 7 + 1) * 0.006;
  const t = wrap01(time * speed + seeded(seed, flock * 7 + 2));
  const dir = seeded(seed, flock * 7 + 3) > 0.5 ? 1 : -1;
  const cx = dir > 0 ? -80 + t * (width + 160) : width + 80 - t * (width + 160);
  const cy = height * (0.14 + seeded(seed, flock * 7 + 4) * 0.2)
    + Math.sin(time * 0.35 + flock) * 14;
  const birds = 5 + Math.floor(seeded(seed, flock * 7 + 5) * 5);
  const scale = 0.7 + seeded(seed, flock * 7 + 6) * 0.7;

  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
  ctx.lineWidth = 2 * scale;
  ctx.lineCap = 'round';
  for (let i = 0; i < birds; i++) {
    const rank = Math.ceil(i / 2);
    const side = i === 0 ? 0 : (i % 2 === 0 ? 1 : -1);
    const bx = cx - dir * rank * 26 * scale;
    const by = cy + side * rank * 13 * scale
      + Math.sin(time * 2.2 + i * 1.7) * 3;
    const flap = Math.sin(time * 9 + i * 1.3 + flock) * 6 * scale;
    const wing = 11 * scale;
    ctx.beginPath();
    ctx.moveTo(bx - wing, by - flap);
    ctx.quadraticCurveTo(bx - wing * 0.4, by + 2, bx, by);
    ctx.quadraticCurveTo(bx + wing * 0.4, by + 2, bx + wing, by - flap);
    ctx.stroke();
  }
  ctx.restore();
}

// --- Hot-air balloons --------------------------------------------------
// Balloons drift with the level wind: they are a readable wind gauge as
// well as scenery. Envelope stripes, basket, and a gentle bob.
function drawBalloon(ctx, x, y, r, hue, time, phase) {
  const bob = Math.sin(time * 0.5 + phase) * r * 0.08;
  const cy = y + bob;
  ctx.save();
  // Envelope with vertical gores.
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.ellipse(x + i * r * 0.32, cy, r * 0.34, r, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0
      ? `hsla(${hue}, 78%, 56%, 0.92)`
      : `hsla(${(hue + 42) % 360}, 82%, 62%, 0.92)`;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(x, cy, r, r, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Highlight so the envelope reads as round, not flat.
  ctx.beginPath();
  ctx.ellipse(x - r * 0.38, cy - r * 0.42, r * 0.22, r * 0.34, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fill();
  // Throat, rigging lines and basket.
  const throatY = cy + r * 0.92;
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.8)';
  ctx.lineWidth = 1.4;
  for (const dx of [-0.42, -0.14, 0.14, 0.42]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * r, throatY - r * 0.12);
    ctx.lineTo(x + dx * r * 0.55, throatY + r * 0.42);
    ctx.stroke();
  }
  ctx.fillStyle = '#92400e';
  const bw = r * 0.52;
  const bh = r * 0.4;
  ctx.fillRect(x - bw / 2, throatY + r * 0.42, bw, bh);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(x - bw / 2, throatY + r * 0.42, bw, bh * 0.3);
  ctx.restore();
}

function drawBalloons(ctx, width, height, time, seed, windSpeed, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const drift = 0.004 + windSpeed * 0.0012;
  for (let i = 0; i < 3; i++) {
    const t = wrap01(time * drift + seeded(seed, 40 + i));
    const x = -90 + t * (width + 180);
    const y = height * (0.13 + seeded(seed, 50 + i) * 0.22);
    const r = 11 + seeded(seed, 60 + i) * 12;
    const hue = Math.floor(seeded(seed, 70 + i) * 360);
    drawBalloon(ctx, x, y, r, hue, time, i * 2.1);
  }
  ctx.restore();
}

// --- Rival tug ---------------------------------------------------------
// Another pilot, far away, towing their own lit strip. It sells the
// premise — everybody here lands on a runway they brought with them —
// and gives the eye a second cable-and-strip silhouette to learn from.
function drawRivalTug(ctx, width, height, time, seed) {
  const t = wrap01(time * 0.006 + seeded(seed, 90));
  const dir = seeded(seed, 91) > 0.5 ? 1 : -1;
  const x = dir > 0 ? -140 + t * (width + 280) : width + 140 - t * (width + 280);
  const y = height * 0.3 + Math.sin(time * 0.4 + seed * 9) * 18;
  const s = 0.44; // distant: well under the hero plane's presence
  const swing = Math.sin(time * 0.7 + seed * 5) * 0.35;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * s, s);
  ctx.globalAlpha = 0.85;

  // Towed strip behind, swinging on its cable.
  const stripX = -120 + Math.sin(swing) * 46;
  const stripY = 44 + Math.cos(swing) * 10;
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-16, 4);
  ctx.quadraticCurveTo(-70, 30 + swing * 22, stripX + 34, stripY);
  ctx.stroke();
  ctx.save();
  ctx.translate(stripX, stripY);
  ctx.rotate(swing * 0.5);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-42, -5, 84, 10);
  ctx.fillStyle = '#f8fafc';
  for (let i = -3; i <= 3; i++) ctx.fillRect(i * 12 - 3, -1, 6, 2);
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.arc(i * 10, -7, 2.2, 0, Math.PI * 2);
    ctx.arc(i * 10, 7, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
  }
  ctx.restore();

  // Tug silhouette: fuselage, wing, tail, spinning prop disc.
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.ellipse(0, 0, 34, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.lineTo(10, -26);
  ctx.lineTo(20, -26);
  ctx.lineTo(14, -2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-30, -2);
  ctx.lineTo(-40, -16);
  ctx.lineTo(-32, -16);
  ctx.lineTo(-24, -3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.ellipse(12, -5, 9, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(36, -16);
  ctx.lineTo(36, 16);
  ctx.stroke();
  ctx.restore();
}

// --- Windsock ----------------------------------------------------------
// A windsock near the lower third, streaming with the level wind. The
// sock angle is the lesson: drop the strip nose-into this.
function drawWindsock(ctx, width, height, time, windSpeed, windFromDeg) {
  const x = width * 0.822;
  const baseY = height * 0.62;
  const poleH = 54;
  const topY = baseY - poleH;
  const droop = Math.max(0, 0.55 - windSpeed * 0.055);
  const flutter = Math.sin(time * (3 + windSpeed)) * 0.05;

  ctx.save();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.lineTo(x, topY);
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(x, topY, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Segmented orange/white sock, tapering, drooping in light wind.
  const segs = 5;
  let px = x;
  let py = topY;
  for (let i = 0; i < segs; i++) {
    const ang = droop + flutter + i * 0.09;
    const len = 13 - i * 1.4;
    const nx = px + Math.cos(ang) * len;
    const ny = py + Math.sin(ang) * len;
    const w0 = 7 - i * 1.1;
    const w1 = 7 - (i + 1) * 1.1;
    ctx.beginPath();
    ctx.moveTo(px, py - w0 / 2);
    ctx.lineTo(nx, ny - w1 / 2);
    ctx.lineTo(nx, ny + w1 / 2);
    ctx.lineTo(px, py + w0 / 2);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#f97316' : '#f8fafc';
    ctx.fill();
    px = nx;
    py = ny;
  }

  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`WIND ${windSpeed} m/s · ${windFromDeg}°`, x - 8, baseY + 16);
  ctx.restore();
}

// --- Chimney smoke + fireflies ----------------------------------------
function drawSmoke(ctx, width, height, time, seed, windSpeed) {
  ctx.save();
  for (let c = 0; c < 4; c++) {
    const cx = width * (0.12 + seeded(seed, 110 + c) * 0.7);
    const cy = height * (0.78 + seeded(seed, 120 + c) * 0.05);
    for (let p = 0; p < 7; p++) {
      const age = wrap01(time * 0.07 + p / 7 + seeded(seed, 130 + c));
      const px = cx + age * (26 + windSpeed * 9);
      const py = cy - age * 74;
      const r = 4 + age * 15;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(226, 232, 240, ${(1 - age) * 0.28})`;
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawFireflies(ctx, width, height, time, seed) {
  ctx.save();
  for (let i = 0; i < 42; i++) {
    const bx = seeded(seed, 200 + i) * width;
    const by = height * (0.58 + seeded(seed, 260 + i) * 0.26);
    const x = bx + Math.sin(time * 0.7 + i * 1.9) * 22;
    const y = by + Math.cos(time * 0.55 + i * 2.6) * 12;
    const glow = 0.35 + 0.65 * Math.abs(Math.sin(time * 1.6 + i * 2.3));
    ctx.beginPath();
    ctx.arc(x, y, 2.1, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(253, 224, 71, ${0.75 * glow})`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(253, 224, 71, ${0.14 * glow})`;
    ctx.fill();
  }
  ctx.restore();
}

// Public entry: one call draws the whole living layer for a valley.
// Night valleys (dark sky) get fireflies instead of birds.
export function drawLivingSky(ctx, state, width, height, time) {
  if (!state || !state.level) return;
  const level = state.level;
  const seed = hashSeed(level.id || level.name || 'valley');
  const night = (level.id || '').includes('night');
  const storm = (level.id || '').includes('storm');

  drawSmoke(ctx, width, height, time, seed, level.windSpeed || 0);
  if (!storm) drawBalloons(ctx, width, height, time, seed, level.windSpeed || 0, night ? 0.5 : 0.92);
  if (night) {
    drawFireflies(ctx, width, height, time, seed);
  } else {
    drawBirdFlock(ctx, width, height, time, seed, 0);
    drawBirdFlock(ctx, width, height, time, seed, 1);
  }
  drawRivalTug(ctx, width, height, time, seed);
  drawWindsock(ctx, width, height, time, level.windSpeed || 0, level.windFromDeg || 0);
}
