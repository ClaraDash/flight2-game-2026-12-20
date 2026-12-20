// Pre-flight briefing for Tow the Runway.
//
// Before a valley starts, the pilot gets the same card a tug crew would
// pin to the hangar wall: wind to anchor into, beacon height, par time,
// fuel, what the terrain does to a swinging strip, and the one-line job.
// It turns the valley select screen into a decision instead of a guess,
// and it teaches the mechanism again in the ten seconds before takeoff:
// there is no airfield down there, the runway arrives with you.

const DEG = Math.PI / 180;

function compass(deg) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
  return points[idx];
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Difficulty from the forces that actually fight the tow: wind speed
// pushes the strip sideways, gusts excite the pendulum, a high beacon
// shrinks the altitude margin, tight fuel punishes a re-tow.
export function briefingFor(level) {
  const wind = level.windSpeed || 0;
  const gust = wind >= 10 ? 3 : wind >= 7 ? 2 : wind >= 5 ? 1 : 0;
  const beaconAlt = level.beacon?.alt ?? 0;
  const fuel = level.fuel ?? 100;
  const par = level.parTime ?? 0;

  let score = 1;
  score += wind >= 9 ? 2 : wind >= 6 ? 1 : 0;
  score += gust >= 2 ? 1 : 0;
  score += beaconAlt >= 250 ? 1 : 0;
  score += fuel <= 96 ? 1 : 0;
  const difficulty = clamp(score, 1, 5);

  const windWord = wind <= 3
    ? 'light air — the strip hangs almost still'
    : wind <= 5
      ? 'a working breeze — expect a steady sideways push'
      : wind <= 8
        ? 'a strong valley wind — the strip will crab and swing'
        : 'storm wind — gusts will keep the pendulum alive';

  const gustWord = gust === 0
    ? 'No gust factor. Drop when the meter is green.'
    : gust === 1
      ? 'Mild gusts. Let the swing settle before you drop.'
      : gust === 2
        ? 'Real gusts. Time the drop between pushes.'
        : 'Violent gusts. A calm ghost on the pendulum gauge is gold.';

  return {
    valley: level.name,
    feature: level.feature || '',
    windFromDeg: level.windFromDeg ?? 0,
    windCompass: compass(level.windFromDeg ?? 0),
    windSpeed: wind,
    windWord,
    gustWord,
    beaconAlt,
    fuel,
    parTime: par,
    difficulty,
    job: 'Tow the strip to the gold ring, swing it nose-into-wind, '
      + 'drop it green, turn back, land on it.',
    anchorHeadingDeg: level.windFromDeg ?? 0,
  };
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

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// Wind arrow: points the way the wind blows toward, labelled with the
// direction it comes from — the heading the strip must anchor on.
function drawWindArrow(ctx, cx, cy, radius, fromDeg, time) {
  const toward = (fromDeg + 180) * DEG;
  const pulse = 1 + Math.sin(time * 2.4) * 0.05;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 42, 74, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Cardinal ticks.
  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '700 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - radius + 11);
  ctx.fillText('S', cx, cy + radius - 4);
  ctx.fillText('W', cx - radius + 9, cy + 3);
  ctx.fillText('E', cx + radius - 9, cy + 3);

  // Arrow shaft and head, rotated to the blow-toward bearing. Canvas
  // angle 0 is east; heading 0 is north, hence the -90 degree shift.
  const a = toward - Math.PI / 2;
  const len = radius * 0.62 * pulse;
  const tipX = cx + Math.cos(a) * len;
  const tipY = cy + Math.sin(a) * len;
  const tailX = cx - Math.cos(a) * len;
  const tailY = cy - Math.sin(a) * len;
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(tipX + Math.cos(a) * 9, tipY + Math.sin(a) * 9);
  ctx.lineTo(tipX + Math.cos(a + 2.55) * 10, tipY + Math.sin(a + 2.55) * 10);
  ctx.lineTo(tipX + Math.cos(a - 2.55) * 10, tipY + Math.sin(a - 2.55) * 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDifficultyPips(ctx, x, y, difficulty) {
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(x + i * 18, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = i < difficulty ? '#f59e0b' : 'rgba(148, 163, 184, 0.35)';
    ctx.fill();
    if (i < difficulty) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}

// The briefing card. Drawn on the valley select screen for the valley
// under the cursor / last flown, anchored bottom-right so the six
// valley cards keep the stage.
export function drawBriefingCard(ctx, level, width, height, time) {
  if (!level) return;
  const brief = briefingFor(level);
  const w = Math.min(380, width - 32);
  const h = 252;
  const x = width - w - 24;
  const y = height - h - 24;
  if (width < 860) return; // narrow screens: valley cards own the space

  ctx.save();
  ctx.shadowColor = 'rgba(4, 12, 24, 0.55)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 5;
  roundRect(ctx, x, y, w, h, 16);
  ctx.fillStyle = 'rgba(8, 20, 38, 0.88)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('PRE-FLIGHT BRIEFING · NO AIRFIELD BELOW', x + 18, y + 26);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(brief.valley, x + 18, y + 54);
  ctx.fillStyle = 'rgba(191, 219, 254, 0.95)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(brief.feature, x + 18, y + 74);

  drawWindArrow(ctx, x + w - 62, y + 62, 42, brief.windFromDeg, time);

  const rows = [
    ['WIND', `${brief.windSpeed} m/s from ${brief.windCompass} (${brief.windFromDeg}°)`],
    ['ANCHOR ON', `heading ${brief.anchorHeadingDeg}° — nose into the wind`],
    ['BEACON', `${brief.beaconAlt} m over the valley floor`],
    ['PAR / FUEL', `${brief.parTime}s par · ${brief.fuel} fuel units`],
  ];
  let ry = y + 100;
  for (const [label, value] of rows) {
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(label, x + 18, ry);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.95)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(value, x + 104, ry);
    ry += 21;
  }

  ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
  ctx.font = '500 12.5px system-ui, sans-serif';
  const notes = wrapLines(ctx, `${brief.windWord}. ${brief.gustWord}`, w - 36);
  for (const line of notes.slice(0, 2)) {
    ctx.fillText(line, x + 18, ry + 4);
    ry += 17;
  }

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('TOW DIFFICULTY', x + 18, y + h - 34);
  drawDifficultyPips(ctx, x + 128, y + h - 38, brief.difficulty);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText('the runway arrives with you', x + 18, y + h - 14);
  ctx.restore();
}
