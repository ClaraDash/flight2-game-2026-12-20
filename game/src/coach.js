// Tow Coach — the opening-ten-seconds guide for Tow the Runway.
//
// The mechanism is unusual: your runway hangs on a tow cable behind you.
// A first-time pilot should understand the whole loop before the beacon
// arrives, so the coach narrates exactly one job at a time, in the order
// the flight demands it:
//
//   1. SWING   bank with A/D and feel the strip pendulum behind the tail
//   2. ALIGN   walk the strip onto the beacon, nose into the wind
//   3. DROP    release with Space while the alignment meter is green
//   4. RETURN  turn back and line up with the runway you just anchored
//   5. LAND    slow, centred, gentle — then roll to a stop on your strip
//
// The coach is pure presentation: it reads flight state, never writes it,
// so the physics, the autopilot and the self-tests stay untouched.

const DEG = Math.PI / 180;

export const COACH_STEPS = [
  {
    id: 'swing',
    verb: 'SWING THE STRIP',
    detail: 'Bank with A / D — the runway on the cable swings like a pendulum.',
  },
  {
    id: 'align',
    verb: 'LINE IT UP INTO THE WIND',
    detail: 'Walk the strip over the gold ring until the meter climbs.',
  },
  {
    id: 'drop',
    verb: 'DROP IT — SPACE',
    detail: 'Green meter means the strip anchors where you want it.',
  },
  {
    id: 'return',
    verb: 'TURN BACK TO YOUR RUNWAY',
    detail: 'It is anchored now. Fly a wide turn and line up on final.',
  },
  {
    id: 'land',
    verb: 'LAND ON THE RUNWAY YOU TOWED',
    detail: 'Slow, centred and gentle. Roll out and stop on the strip.',
  },
];

function wrapAngle(a) {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function compass(deg) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return points[idx];
}

// Which single job is the pilot on right now? Returns an index into
// COACH_STEPS plus a live sub-line built from the actual flight state,
// so the guidance always matches what is on screen.
export function coachStep(state) {
  if (!state) return { index: 0, live: '' };
  const level = state.level || {};
  const windFrom = level.windFromDeg ?? 0;
  const windSpeed = level.windSpeed ?? 0;

  if (state.phase === 'tow') {
    const align = Math.round(state.alignment || 0);
    if (align >= 78) {
      return {
        index: 2,
        live: `Alignment ${align}% — green. Space drops the strip into the wind.`,
      };
    }
    if (align >= 45) {
      const parts = state.alignmentParts || {};
      const weakest = weakestPart(parts);
      return {
        index: 1,
        live: `Alignment ${align}%. ${weakestHint(weakest, state)}`,
      };
    }
    const swingDeg = Math.round(Math.abs(state.swing || 0) / DEG);
    return {
      index: 0,
      live: `Wind ${windSpeed} m/s from the ${compass(windFrom)}. `
        + `Strip swinging ${swingDeg}° behind you — bank to steer it.`,
    };
  }

  if (state.phase === 'anchored') {
    const strip = state.runway;
    if (!strip) return { index: 3, live: 'Strip anchored. Turn back for it.' };
    const dx = strip.x - state.x;
    const dy = strip.y - state.y;
    const dist = Math.round(Math.hypot(dx, dy));
    const bearing = Math.atan2(dx, dy);
    const offNose = Math.abs(wrapAngle(bearing - state.heading)) / DEG;
    const anchor = Math.round(state.anchorQuality || 0);
    if (dist < 900 && offNose < 35) {
      return {
        index: 4,
        live: `Final approach: strip ${dist} m ahead, anchored at ${anchor}%. `
          + 'Ease the throttle, keep her centred.',
      };
    }
    const side = wrapAngle(bearing - state.heading) > 0 ? 'right' : 'left';
    return {
      index: 3,
      live: `Your runway is ${dist} m away, off your ${side} wing. `
        + `Anchored at ${anchor}% — turn back and line up into the wind.`,
    };
  }

  if (state.phase === 'rollout') {
    return {
      index: 4,
      live: 'Touchdown on your own strip. Brake gently and roll to a stop.',
    };
  }
  if (state.phase === 'landed') {
    return { index: 4, live: 'Down and stopped on the runway you towed.' };
  }
  return { index: 0, live: '' };
}

function weakestPart(parts) {
  const entries = [
    ['position', parts.position ?? 1],
    ['heading', parts.heading ?? 1],
    ['calm', parts.calm ?? 1],
    ['altitude', parts.altitude ?? 1],
  ];
  entries.sort((a, b) => a[1] - b[1]);
  return entries[0][0];
}

function weakestHint(part, state) {
  switch (part) {
    case 'position':
      return 'The strip is off the ring — bank toward the gold beacon.';
    case 'heading':
      return 'The strip is crossed with the wind — swing it nose-into-wind.';
    case 'calm':
      return 'The strip is still swinging — level the wings and let it settle.';
    case 'altitude':
      return state.alt > (state.level?.beacon?.alt ?? 0)
        ? 'Too high over the ring — ease down toward the beacon height.'
        : 'Too low under the ring — climb a little before you drop.';
    default:
      return 'Keep walking the strip onto the ring.';
  }
}

// Checklist state for the five jobs: done / current / upcoming. The HUD
// draws this as a compact rail so the whole loop is visible at a glance,
// which is the fastest way to teach an unusual mechanism.
export function coachChecklist(state) {
  const { index } = coachStep(state);
  return COACH_STEPS.map((step, i) => ({
    ...step,
    status: i < index ? 'done' : i === index ? 'current' : 'upcoming',
  }));
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Draw the coach card: current verb in large type, one live detail
// (wrapped to two short lines), and the five-step rail underneath.
// It lives in the left column under the mission chip, so the beacon
// ring and the swinging strip keep the centre of the chase view.
export function drawCoach(ctx, state, width, height, time) {
  if (!state || state.phase === 'landed') return;
  const { index, live } = coachStep(state);
  const step = COACH_STEPS[index];
  const cardW = Math.min(302, width - 40);
  const cardH = 98;
  const x = 16;
  const y = 88;
  void height;

  ctx.save();
  // Card body with a soft shadow so it reads over bright sky and terrain.
  ctx.shadowColor = 'rgba(4, 12, 24, 0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  roundedRect(ctx, x, y, cardW, cardH, 14);
  ctx.fillStyle = 'rgba(8, 20, 38, 0.6)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = index === 2
    ? `rgba(74, 222, 128, ${0.65 + 0.35 * Math.sin(time * 6)})`
    : 'rgba(125, 211, 252, 0.45)';
  ctx.lineWidth = index === 2 ? 2.5 : 1.5;
  ctx.stroke();

  // Step counter, e.g. "STEP 3 OF 5".
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`TOW COACH · STEP ${index + 1} OF ${COACH_STEPS.length}`, x + 14, y + 20);

  // The one job, big — shrunk to fit the column when the verb is long.
  ctx.fillStyle = index === 2 ? '#4ade80' : '#f8fafc';
  let verbSize = 21;
  ctx.font = `800 ${verbSize}px system-ui, sans-serif`;
  while (ctx.measureText(step.verb).width > cardW - 28 && verbSize > 13) {
    verbSize -= 1;
    ctx.font = `800 ${verbSize}px system-ui, sans-serif`;
  }
  ctx.fillText(step.verb, x + 14, y + 45);

  // Live detail from the actual flight state, wrapped to two lines.
  ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
  ctx.font = '500 12px system-ui, sans-serif';
  const detail = live || step.detail;
  wrapTwoLines(ctx, detail, x + 14, y + 62, cardW - 28, 15);

  // Five-step rail: filled dots for done, pulsing ring for current.
  const railY = y + cardH - 10;
  const railX0 = x + 14;
  const railX1 = x + cardW - 14;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(railX0, railY);
  ctx.lineTo(railX1, railY);
  ctx.stroke();
  for (let i = 0; i < COACH_STEPS.length; i++) {
    const cx = railX0 + (railX1 - railX0) * (i / (COACH_STEPS.length - 1));
    ctx.beginPath();
    if (i < index) {
      ctx.fillStyle = '#4ade80';
      ctx.arc(cx, railY, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (i === index) {
      ctx.fillStyle = '#fbbf24';
      ctx.arc(cx, railY, 4.5 + Math.sin(time * 5) * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, railY, 8, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
      ctx.arc(cx, railY, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function trimToWidth(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 4 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function wrapTwoLines(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  let truncated = false;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === 2) { truncated = true; break; }
    } else line = test;
  }
  if (lines.length < 2 && line) lines.push(line);
  if (truncated && lines.length === 2) lines[1] = `${lines[1]}…`;
  lines.slice(0, 2).forEach((l, i) => {
    ctx.fillText(i === 1 ? trimToWidth(ctx, l, maxWidth) : l, x, y + i * lineHeight);
  });
}
