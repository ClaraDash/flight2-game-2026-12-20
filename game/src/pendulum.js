// Pendulum gauge for Tow the Runway.
//
// The hardest thing to learn is invisible in a chase view: the strip is
// a pendulum, and where it will be in two seconds matters more than
// where it is now. This gauge makes the pendulum legible:
//
//   - a swing arc with the strip's recent trail fading behind it
//   - a ghost marker predicting where the swing settles next
//   - a green centre band: drop while the ghost sits inside it and the
//     strip anchors calm instead of slewing sideways
//   - cable tension tint: taut gold in a hard bank, slack blue level
//
// Pure presentation again: it reads swing state, integrates a tiny
// damped-pendulum prediction, and never touches the flight model.

const TRAIL_MAX = 90;
const trail = []; // {angle, at}
let lastSampleAt = -1;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Integrate the pendulum forward: restoring force toward trail-behind,
// damping from the cable and the strip's own drag. Mirrors the feel of
// the flight model without importing it, so the gauge stays a display.
export function predictSwing(swing, swingVel, seconds = 1.6) {
  let angle = swing;
  let vel = swingVel;
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    const restoring = -2.35 * Math.sin(angle);
    const damping = -0.62 * vel;
    vel += (restoring + damping) * dt;
    angle += vel * dt;
  }
  return { angle, vel };
}

// How calm will the strip be at the predicted settle point? 1 is dead
// still on the centreline; the logbook's Calm Pendulum badge and the
// alignment meter's calm part both reward exactly this.
export function settleCalm(swing, swingVel) {
  const predicted = predictSwing(swing, swingVel);
  const anglePart = clamp(1 - Math.abs(predicted.angle) / 0.55, 0, 1);
  const velPart = clamp(1 - Math.abs(predicted.vel) / 0.8, 0, 1);
  return anglePart * 0.6 + velPart * 0.4;
}

function sampleTrail(swing, time) {
  if (time - lastSampleAt < 1 / 30) return;
  lastSampleAt = time;
  trail.push({ angle: swing, at: time });
  while (trail.length > TRAIL_MAX) trail.shift();
  // Drop stale samples after a pause or a level restart.
  while (trail.length && time - trail[0].at > 3.2) trail.shift();
}

export function resetTrail() {
  trail.length = 0;
  lastSampleAt = -1;
}

function arcPoint(cx, cy, radius, swing) {
  // Swing 0 hangs straight down the gauge; positive swing tips right.
  const a = Math.PI / 2 + clamp(swing, -1.15, 1.15);
  return { x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Draw the gauge bottom-centre, above the instrument panel. Only while
// towing: once the strip is anchored the pendulum lesson is over and
// the approach guidance owns the screen.
export function drawPendulumGauge(ctx, state, width, height, time) {
  if (!state || state.phase !== 'tow') {
    if (state && state.phase !== 'tow') resetTrail();
    return;
  }
  sampleTrail(state.swing || 0, time);

  const w = 238;
  const h = 98;
  // Lower-left pocket gauge, clear of the aircraft and the strip,
  // sitting just above the thin instrument bar.
  const x = 16;
  const y = height - h - 104;
  const cx = x + w / 2;
  const cy = y + 22;
  const radius = 56;

  ctx.save();
  ctx.shadowColor = 'rgba(4, 12, 24, 0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = 'rgba(8, 20, 38, 0.55)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('STRIP PENDULUM · GHOST = SETTLE POINT', cx, y + 15);

  // Swing arc track.
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI / 2 - 1.05, Math.PI / 2 + 1.05);
  ctx.stroke();

  // Green calm band in the middle of the arc.
  const calm = settleCalm(state.swing || 0, state.swingVel || 0);
  ctx.strokeStyle = calm > 0.72
    ? 'rgba(74, 222, 128, 0.95)'
    : 'rgba(74, 222, 128, 0.45)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI / 2 - 0.22, Math.PI / 2 + 0.22);
  ctx.stroke();

  // Tick labels: bank left / calm / bank right.
  ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
  ctx.font = '600 9px system-ui, sans-serif';
  const left = arcPoint(cx, cy, radius + 13, -0.95);
  const right = arcPoint(cx, cy, radius + 13, 0.95);
  ctx.fillText('SWING', left.x, left.y);
  ctx.fillText('SWING', right.x, right.y);

  // Trail of recent swing angles, fading with age.
  for (let i = 0; i < trail.length; i++) {
    const age = time - trail[i].at;
    const alpha = clamp(1 - age / 3.2, 0, 1) * 0.55;
    if (alpha <= 0.02) continue;
    const p = arcPoint(cx, cy, radius, trail[i].angle);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(251, 191, 36, ${alpha})`;
    ctx.fill();
  }

  // Cable line from pivot to the strip marker; tint by tension, which
  // grows with bank and swing rate.
  const tension = clamp(
    Math.abs(state.bank || 0) * 0.7 + Math.abs(state.swingVel || 0) * 0.45,
    0, 1,
  );
  const now = arcPoint(cx, cy, radius, state.swing || 0);
  ctx.strokeStyle = tension > 0.55
    ? 'rgba(251, 191, 36, 0.95)'
    : 'rgba(125, 211, 252, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(now.x, now.y);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  // Predicted settle ghost: hollow strip bar where the swing ends up.
  const predicted = predictSwing(state.swing || 0, state.swingVel || 0);
  const ghost = arcPoint(cx, cy, radius, predicted.angle);
  ctx.save();
  ctx.translate(ghost.x, ghost.y);
  ctx.rotate(predicted.angle * 0.8);
  ctx.strokeStyle = calm > 0.72 ? '#4ade80' : 'rgba(248, 250, 252, 0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-17, -4, 34, 8);
  ctx.beginPath();
  ctx.moveTo(-11, 0);
  ctx.lineTo(11, 0);
  ctx.stroke();
  ctx.restore();

  // The strip itself, solid, at its current swing angle.
  ctx.save();
  ctx.translate(now.x, now.y);
  ctx.rotate((state.swing || 0) * 0.8);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-19, -5, 38, 10);
  ctx.fillStyle = '#f8fafc';
  for (let i = -2; i <= 2; i++) ctx.fillRect(i * 8 - 2.5, -1, 5, 2);
  ctx.fillStyle = '#fbbf24';
  for (const dx of [-17, -8.5, 0, 8.5, 17]) {
    ctx.beginPath();
    ctx.arc(dx, -6.5, 1.8, 0, Math.PI * 2);
    ctx.arc(dx, 6.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Calm readout under the arc.
  ctx.fillStyle = calm > 0.72 ? '#4ade80' : 'rgba(226, 232, 240, 0.9)';
  ctx.font = '800 12px system-ui, sans-serif';
  const label = calm > 0.72
    ? `SETTLING CALM ${Math.round(calm * 100)}% — DROP WINDOW`
    : `SETTLE CALM ${Math.round(calm * 100)}% · LEVEL OFF`;
  ctx.fillText(label, cx, y + h - 8);
  ctx.restore();
}
