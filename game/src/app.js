// Tow the Runway — shell, input and game loop.
// Your runway is on a tow cable behind you: swing it into the wind,
// drop it at the beacon, turn back, and land on the runway you towed.

import { clamp, angleWrap } from './rng.js';
import { LEVELS } from './levels.js';
import { scatterTrees, villageHouses, cloudField } from './world.js';
import {
  createFlight, stepFlight, releaseRunway, retowRunway, finalScore,
} from './physics.js';
import { autopilotInput } from './autopilot.js';
import { drawScene } from './render.js';
import { drawFlightHud, SLOGAN, SLOGAN_SUB } from './hud.js';
import { FlightSound } from './sound.js';
import { makeShotState, shotFromQuery } from './shots.js';
import { drawCoach } from './coach.js';
import { drawLivingSky } from './sky-life.js';
import {
  recordFlight, queueBadgeToasts, drawBadgeToasts, logbookSummaryLine,
} from './logbook.js';
import { drawPendulumGauge, resetTrail } from './pendulum.js';
import { drawBriefingCard } from './briefing.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const sound = new FlightSound();
const assetCache = new Map();
let buttons = [];
let hoverButton = null;

const app = {
  screen: 'title',
  levelIndex: 0,
  state: null,
  assets: null,
  time: 0,
  frozen: false,
  renderTime: null,
  endTimer: 0,
  autopilot: false,
  autopilotMemory: { stage: 'tow', until: 0, leg: 0 },
  progress: loadProgress(),
  keys: new Set(),
  drag: null,
  message: '',
  // Drop-time snapshot for the logbook: alignment and calm at release
  // no longer exist by touchdown, so capture them when Space is hit.
  dropSnapshot: null,
  loggedFlight: false,
};

function loadProgress() {
  try {
    return JSON.parse(window.localStorage.getItem('tow-the-runway-v1')) || { stars: {}, best: {} };
  } catch {
    return { stars: {}, best: {} };
  }
}

function saveProgress() {
  try {
    window.localStorage.setItem('tow-the-runway-v1', JSON.stringify(app.progress));
  } catch {
    // Private mode: progress simply does not persist.
  }
}

function assetsFor(level) {
  if (!assetCache.has(level.id)) {
    assetCache.set(level.id, {
      trees: scatterTrees(level),
      houses: villageHouses(level),
      clouds: cloudField(level),
    });
  }
  return assetCache.get(level.id);
}

function startLevel(index) {
  app.levelIndex = clamp(index, 0, LEVELS.length - 1);
  const level = LEVELS[app.levelIndex];
  app.state = createFlight(level);
  app.state.camHeading = app.state.heading;
  app.state.message = 'TOW THE STRIP TO THE GOLD RING — IT SWINGS BEHIND YOU';
  app.state.messageTime = 6;
  app.assets = assetsFor(level);
  app.screen = 'playing';
  app.endTimer = 0;
  app.dropSnapshot = null;
  app.loggedFlight = false;
  resetTrail();
  app.autopilot = false;
  app.autopilotMemory = { stage: 'tow', until: 0, leg: 0 };
  sound.ensureStarted();
  setStatus(`${level.name}: tow the runway to the beacon, swing it into the wind, release with Space, then land on it.`);
}

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function totalStars() {
  return Object.values(app.progress.stars).reduce((a, b) => a + b, 0);
}

// ---------- input ----------

function currentInput() {
  const keys = app.keys;
  let bank = 0;
  let pitch = 0;
  let throttleDelta = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) bank -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) bank += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) pitch += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) pitch -= 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) throttleDelta += 1;
  if (keys.has('KeyC') || keys.has('Minus')) throttleDelta -= 1;
  if (app.drag) {
    bank = clamp(app.drag.dx / 170, -1, 1);
    pitch = clamp(-app.drag.dy / 150, -1, 1);
  }
  return { bank, pitch, throttleDelta };
}

function doRelease() {
  if (app.screen !== 'playing' || !app.state) return;
  const snapshot = {
    alignment: app.state.alignment || 0,
    calm: app.state.alignmentParts?.calm ?? 0,
  };
  if (releaseRunway(app.state)) {
    // Keep the best drop of the flight for logbook badges.
    if (!app.dropSnapshot || snapshot.alignment > app.dropSnapshot.alignment) {
      app.dropSnapshot = snapshot;
    }
    sound.ensureStarted();
    sound.releaseClunk();
    setStatus(app.state.message);
  }
}

function doRetow() {
  if (app.screen !== 'playing' || !app.state) return;
  if (retowRunway(app.state)) sound.retowClick();
  setStatus(app.state.message);
}

window.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
    event.preventDefault();
  }
  if (event.repeat) return;
  app.keys.add(event.code);
  sound.ensureStarted();
  if (event.code === 'Space' || event.code === 'KeyF') {
    if (app.screen === 'title') startLevel(app.levelIndex);
    else doRelease();
  } else if (event.code === 'KeyT') doRetow();
  else if (event.code === 'KeyM') toggleMute();
  else if (event.code === 'KeyG' && app.screen === 'playing') {
    app.autopilot = !app.autopilot;
    app.autopilotMemory = { stage: app.state.phase === 'tow' ? 'tow' : 'circuit', until: 0, leg: 0 };
    app.state.message = app.autopilot ? 'AUTOPILOT DEMO ON — G TO TAKE BACK THE STICK' : 'YOUR STICK AGAIN';
    app.state.messageTime = 4;
  } else if (event.code === 'KeyP' || event.code === 'Escape') {
    if (app.screen === 'playing') app.screen = 'paused';
    else if (app.screen === 'paused') app.screen = 'playing';
    else if (app.screen === 'help' || app.screen === 'select') app.screen = 'title';
  } else if (event.code === 'KeyR') {
    if (['playing', 'paused', 'win', 'fail'].includes(app.screen)) startLevel(app.levelIndex);
  } else if (event.code === 'Enter') {
    if (app.screen === 'title' || app.screen === 'select') startLevel(app.levelIndex);
    else if (app.screen === 'win') startLevel(Math.min(app.levelIndex + 1, LEVELS.length - 1));
    else if (app.screen === 'fail') startLevel(app.levelIndex);
  } else if (event.code === 'KeyH') {
    app.screen = app.screen === 'help' ? 'title' : 'help';
  } else if (/^Digit[1-6]$/.test(event.code) && (app.screen === 'select' || app.screen === 'title')) {
    startLevel(Number(event.code.slice(5)) - 1);
  }
});
window.addEventListener('keyup', (event) => app.keys.delete(event.code));
window.addEventListener('blur', () => app.keys.clear());

function toggleMute() {
  sound.ensureStarted();
  sound.setMuted(!sound.muted);
}

function canvasPos(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

canvas.addEventListener('pointerdown', (event) => {
  sound.ensureStarted();
  const pos = canvasPos(event);
  const hit = buttons.find((b) => pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h);
  if (hit) {
    sound.uiClick();
    hit.action();
    return;
  }
  if (app.screen === 'playing') {
    app.drag = { startX: pos.x, startY: pos.y, dx: 0, dy: 0 };
    canvas.setPointerCapture(event.pointerId);
  }
});
canvas.addEventListener('pointermove', (event) => {
  const pos = canvasPos(event);
  hoverButton = buttons.find((b) => pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h) || null;
  canvas.style.cursor = hoverButton ? 'pointer' : 'default';
  if (app.drag) {
    app.drag.dx = pos.x - app.drag.startX;
    app.drag.dy = pos.y - app.drag.startY;
  }
});
canvas.addEventListener('pointerup', () => { app.drag = null; });
canvas.addEventListener('pointercancel', () => { app.drag = null; });

// ---------- drawing helpers for the shell ----------

function drawButton(x, y, w, h, label, action, primary = false) {
  const hovered = hoverButton && hoverButton.label === label && hoverButton.x === x;
  buttons.push({ x, y, w, h, label, action });
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 11);
  ctx.fillStyle = primary ? (hovered ? '#ffc94d' : '#ffd65a') : (hovered ? 'rgba(40,80,115,0.92)' : 'rgba(13,34,54,0.88)');
  ctx.fill();
  ctx.strokeStyle = primary ? '#fff3c4' : 'rgba(140,220,255,0.65)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = primary ? '#14263c' : '#eaf6ff';
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.fillText(label, x + w / 2, y + h / 2 + 6);
}

function overlayPanel(x, y, w, h) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fillStyle = 'rgba(7,19,33,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,255,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawStars(cx, cy, earned, size = 30) {
  for (let i = 0; i < 3; i++) {
    const x = cx + (i - 1) * size * 1.7;
    ctx.beginPath();
    for (let p = 0; p < 10; p++) {
      const radius = p % 2 === 0 ? size : size * 0.45;
      const a = -Math.PI / 2 + (p * Math.PI) / 5;
      const px = x + Math.cos(a) * radius;
      const py = cy + Math.sin(a) * radius;
      if (p === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = i < earned ? '#ffd65a' : 'rgba(255,255,255,0.16)';
    ctx.fill();
    ctx.strokeStyle = i < earned ? '#fff3c4' : 'rgba(200,230,255,0.4)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}

function drawTitleScreen(width, height) {
  ctx.fillStyle = 'rgba(4,12,22,0.34)';
  ctx.fillRect(0, 0, width, height);
  const panelW = Math.min(640, width - 80);
  const x = 56;
  const y = Math.max(42, height * 0.09);
  overlayPanel(x, y, panelW, 552);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 57px system-ui, sans-serif';
  ctx.fillText('TOW THE', x + 40, y + 82);
  ctx.fillText('RUNWAY', x + 40, y + 142);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.fillText(SLOGAN, x + 40, y + 184);
  ctx.fillStyle = 'rgba(220,242,255,0.94)';
  ctx.font = '600 16.5px system-ui, sans-serif';
  const lines = [
    'Six valleys, no airfields. Your tug plane tows a floating',
    'runway on a cable, swinging behind you like a pendulum.',
    'Bank to swing it into the wind at the gold beacon, drop it,',
    'turn back — and land on the runway you towed.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, x + 40, y + 220 + i * 25));
  ctx.fillStyle = 'rgba(170,220,250,0.9)';
  ctx.font = '700 13.5px system-ui, sans-serif';
  ctx.fillText(`6 VALLEYS · 18 STARS · EARNED ${totalStars()} ★ · KEYBOARD + MOUSE`, x + 40, y + 336);
  ctx.fillStyle = 'rgba(251,191,36,0.95)';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText(logbookSummaryLine(), x + 40, y + 356);
  drawButton(x + 40, y + 362, 252, 54, '▶  FLY THE TOW', () => startLevel(app.levelIndex), true);
  drawButton(x + 308, y + 362, 252, 54, 'SELECT VALLEY', () => { app.screen = 'select'; });
  drawButton(x + 40, y + 430, 252, 46, 'HOW TO FLY (H)', () => { app.screen = 'help'; });
  drawButton(x + 308, y + 430, 252, 46, sound.muted ? 'SOUND: OFF (M)' : 'SOUND: ON (M)', toggleMute);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(190,228,255,0.85)';
  ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillText('A/D bank · W/S pitch · Shift/C throttle · Space drop · T re-tow · G autopilot demo', x + 40, y + 520);
}

function drawSelectScreen(width, height) {
  ctx.fillStyle = 'rgba(4,12,22,0.62)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText('CHOOSE YOUR VALLEY', width / 2, 76);
  ctx.fillStyle = 'rgba(225,244,255,0.94)';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`${SLOGAN_SUB} · ${totalStars()} of 18 stars earned`, width / 2, 106);
  const cardW = Math.min(372, (width - 140) / 3);
  const cardH = 218;
  const startX = width / 2 - (cardW * 3 + 36) / 2;
  LEVELS.forEach((level, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = startX + col * (cardW + 18);
    const y = 140 + row * (cardH + 20);
    const p = level.palette;
    const grad = ctx.createLinearGradient(x, y, x, y + cardH);
    grad.addColorStop(0, p.skyMid);
    grad.addColorStop(0.55, p.horizon);
    grad.addColorStop(1, p.groundMid);
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = i === app.levelIndex ? '#ffd65a' : 'rgba(255,255,255,0.55)';
    ctx.lineWidth = i === app.levelIndex ? 3.4 : 1.6;
    ctx.stroke();
    // Mini valley art: peaks, sun or moon, and the strip on its cable.
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 16);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(x + cardW * 0.78, y + 42, p.night > 0.8 ? 15 : 20, 0, Math.PI * 2);
    ctx.fillStyle = p.sun;
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 118);
    ctx.lineTo(x + cardW * 0.24, y + 44);
    ctx.lineTo(x + cardW * 0.42, y + 96);
    ctx.lineTo(x + cardW * 0.62, y + 36);
    ctx.lineTo(x + cardW * 0.82, y + 92);
    ctx.lineTo(x + cardW, y + 58);
    ctx.lineTo(x + cardW, y + 118);
    ctx.closePath();
    ctx.fillStyle = p.nearMountain;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    const stripCx = x + cardW * 0.5;
    const stripCy = y + 84;
    ctx.beginPath();
    ctx.moveTo(stripCx - 52, stripCy + 30);
    ctx.lineTo(stripCx + 52, stripCy + 30);
    ctx.lineTo(stripCx + 20, stripCy - 26);
    ctx.lineTo(stripCx - 20, stripCy - 26);
    ctx.closePath();
    ctx.fillStyle = '#2e333c';
    ctx.fill();
    ctx.strokeStyle = '#aef3ff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(stripCx, stripCy + 24);
    ctx.lineTo(stripCx, stripCy - 18);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.setLineDash([7, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    ctx.beginPath();
    ctx.roundRect(x, y + cardH - 118, cardW, 118, 16);
    ctx.fillStyle = 'rgba(7,19,33,0.82)';
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 23px system-ui, sans-serif';
    ctx.fillText(`${i + 1}. ${level.name}`, x + 20, y + cardH - 82);
    ctx.fillStyle = 'rgba(215,240,255,0.94)';
    ctx.font = '600 13.5px system-ui, sans-serif';
    ctx.fillText(level.subtitle, x + 20, y + cardH - 58);
    ctx.fillText(`${level.feature} · wind ${String(level.windFromDeg).padStart(3, '0')}°/${level.windSpeed}`, x + 20, y + cardH - 36);
    const stars = app.progress.stars[level.id] || 0;
    ctx.fillStyle = '#ffd65a';
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText('★'.repeat(stars) + '☆'.repeat(3 - stars), x + 20, y + cardH - 12);
    const best = app.progress.best[level.id];
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(200,235,255,0.9)';
    ctx.font = '700 12.5px system-ui, sans-serif';
    ctx.fillText(best ? `BEST ${best}` : `PAR ${Math.floor(level.parTime / 60)}:${String(level.parTime % 60).padStart(2, '0')}`, x + cardW - 18, y + cardH - 12);
    buttons.push({ x, y, w: cardW, h: cardH, label: level.name, action: () => startLevel(i) });
  });
  drawButton(width / 2 - 120, height - 72, 240, 48, 'BACK (ESC)', () => { app.screen = 'title'; });
}

function drawHelpScreen(width, height) {
  ctx.fillStyle = 'rgba(4,12,22,0.66)';
  ctx.fillRect(0, 0, width, height);
  const w = Math.min(820, width - 90);
  const x = width / 2 - w / 2;
  const y = Math.max(34, height * 0.07);
  overlayPanel(x, y, w, Math.min(620, height - 70));
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.fillText('HOW TO TOW A RUNWAY', x + 42, y + 58);
  const steps = [
    ['1 · TOW', 'The strip trails 150 m behind you on a cable. It swings like a pendulum — every bank throws it wide.'],
    ['2 · SWING', 'Fly over the gold DROP ZONE ring so the strip trails onto it, nose into the wind (watch the windsock). The alignment meter turns green.'],
    ['3 · DROP', 'Press SPACE to anchor the runway. A crooked drop drifts downwind — fly low over it and press T to pick the cable up and tow again.'],
    ['4 · LAND', 'Turn back, line up on your own strip, and touch down near 110 km/h with a gentle sink. Roll out to a stop.'],
    ['5 · COACH', 'The tow coach calls one job at a time and the pendulum gauge ghosts where the strip settles — drop while the ghost sits in the green band. Landings write logbook pages and earn twelve mechanism badges.'],
  ];
  let ly = y + 100;
  for (const [head, body] of steps) {
    ctx.fillStyle = '#6ef2ff';
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText(head, x + 42, ly);
    ctx.fillStyle = 'rgba(228,245,255,0.95)';
    ctx.font = '600 15px system-ui, sans-serif';
    wrapText(body, x + 150, ly, w - 196, 21);
    ly += 58;
  }
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.fillText('CONTROLS', x + 42, ly + 8);
  ctx.fillStyle = 'rgba(228,245,255,0.95)';
  ctx.font = '600 15px system-ui, sans-serif';
  const controls = [
    'A / D or ← / →  bank (this is what swings the runway)      W / S or ↑ / ↓  pitch',
    'Shift  throttle up      C  throttle down / brake      Space / F  drop the runway',
    'T  re-tow      P  pause      R  restart      M  mute      G  autopilot demo',
    'Mouse: drag to steer, click buttons. Fuel burns faster at full throttle —',
    'a sortie is a decision, not a cruise. Stall speed is about 61 km/h.',
  ];
  controls.forEach((line, i) => ctx.fillText(line, x + 42, ly + 38 + i * 24));
  drawButton(width / 2 - 150, y + Math.min(620, height - 70) - 72, 300, 50, 'FLY (ENTER)', () => startLevel(app.levelIndex), true);
}

function wrapText(text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, ly);
      line = word;
      ly += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, ly);
}

function drawPauseScreen(width, height) {
  ctx.fillStyle = 'rgba(4,12,22,0.55)';
  ctx.fillRect(0, 0, width, height);
  const w = 440;
  const x = width / 2 - w / 2;
  const y = height / 2 - 230;
  overlayPanel(x, y, w, 460);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 38px system-ui, sans-serif';
  ctx.fillText('PAUSED', width / 2, y + 70);
  ctx.fillStyle = 'rgba(220,242,255,0.92)';
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(SLOGAN_SUB, width / 2, y + 102);
  drawButton(x + 70, y + 132, 300, 52, 'RESUME (P)', () => { app.screen = 'playing'; }, true);
  drawButton(x + 70, y + 198, 300, 52, 'RESTART VALLEY (R)', () => startLevel(app.levelIndex));
  drawButton(x + 70, y + 264, 300, 52, 'HOW TO FLY', () => { app.screen = 'help'; });
  drawButton(x + 70, y + 330, 300, 52, 'SELECT VALLEY', () => { app.screen = 'select'; });
  drawButton(x + 70, y + 396, 300, 44, sound.muted ? 'SOUND: OFF (M)' : 'SOUND: ON (M)', toggleMute);
}

function drawWinScreen(width, height) {
  const state = app.state;
  const score = finalScore(state);
  ctx.fillStyle = 'rgba(4,16,12,0.42)';
  ctx.fillRect(0, 0, width, height);
  const w = Math.min(640, width - 90);
  const x = width / 2 - w / 2;
  const y = Math.max(36, height * 0.08);
  overlayPanel(x, y, w, 540);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7dff9a';
  ctx.font = '900 42px system-ui, sans-serif';
  ctx.fillText('LANDED ON YOUR RUNWAY', width / 2, y + 66);
  ctx.fillStyle = 'rgba(228,245,255,0.94)';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`${state.level.name} — you brought the airfield with you.`, width / 2, y + 96);
  drawStars(width / 2, y + 150, score.stars, 34);
  const rows = [
    ['Anchor quality', `${Math.round(score.anchor)}%`, Math.round(score.anchor * 9)],
    ['Touchdown', `${Math.round(score.landing)}%`, Math.round(score.landing * 11)],
    ['Time bonus', `${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')}`, Math.round(score.timeBonus * 4)],
    ['Fuel remaining', `${Math.round(state.fuel)}`, Math.round(score.fuelBonus * 3)],
  ];
  let ry = y + 216;
  ctx.font = '700 16px system-ui, sans-serif';
  for (const [label, value, points] of rows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(205,235,255,0.92)';
    ctx.fillText(label, x + 70, ry);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value, width / 2 + 40, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd65a';
    ctx.fillText(String(points), x + w - 70, ry);
    ry += 34;
  }
  ctx.beginPath();
  ctx.moveTo(x + 60, ry - 16);
  ctx.lineTo(x + w - 60, ry - 16);
  ctx.strokeStyle = 'rgba(140,220,255,0.45)';
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.fillText('TOTAL', x + 70, ry + 16);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 27px ui-monospace, Menlo, monospace';
  ctx.fillText(String(score.total), x + w - 70, ry + 18);
  const last = app.levelIndex >= LEVELS.length - 1;
  drawButton(x + 50, y + 452, 252, 54, last ? 'FLY IT AGAIN (R)' : 'NEXT VALLEY (ENTER)', () => {
    if (last) startLevel(app.levelIndex);
    else startLevel(app.levelIndex + 1);
  }, true);
  drawButton(x + w - 302, y + 452, 252, 54, 'SELECT VALLEY', () => { app.screen = 'select'; });
}

function failTips(state) {
  if (state.phase === 'field') {
    return [
      'A gentle field landing is still a miss: the strip is the goal.',
      'If the drop was crooked, re-tow it with T instead of forcing it.',
      'Come back slower, sink under 5 m/s, and aim a third down the strip.',
    ];
  }
  if (state.message.includes('OWN RUNWAY')) {
    return [
      'Touch down near 110 km/h, sink under 5 m/s, wings level.',
      'Line up early — the compass bug ▬ marks your strip.',
      'Too high or too fast over the threshold? Go around, do not dive.',
    ];
  }
  if (state.message.includes('UNDERSIDE')) {
    return [
      'Your runway floats at drop altitude — climb before crossing it.',
      'Approach from the green threshold end, into the wind.',
    ];
  }
  return [
    'The valley walls are higher than they look — climb before turning.',
    'Keep the strip swinging calm: small banks, early corrections.',
    'Watch fuel: full throttle burns it twice as fast.',
  ];
}

function drawFailScreen(width, height) {
  const state = app.state;
  ctx.fillStyle = 'rgba(22,6,6,0.5)';
  ctx.fillRect(0, 0, width, height);
  const w = Math.min(680, width - 90);
  const x = width / 2 - w / 2;
  const y = Math.max(40, height * 0.1);
  overlayPanel(x, y, w, 470);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff8a7a';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText(state.phase === 'field' ? 'DOWN — BUT NOT ON THE STRIP' : 'THE TOW ENDS HERE', width / 2, y + 66);
  ctx.fillStyle = 'rgba(255,235,225,0.95)';
  ctx.font = '700 16.5px system-ui, sans-serif';
  wrapTextCentered(state.message, width / 2, y + 104, w - 110, 24);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd65a';
  ctx.font = '900 16px system-ui, sans-serif';
  ctx.fillText('FOR THE NEXT TOW', x + 60, y + 186);
  ctx.fillStyle = 'rgba(228,245,255,0.94)';
  ctx.font = '600 15.5px system-ui, sans-serif';
  failTips(state).forEach((tip, i) => {
    ctx.fillText('·', x + 60, y + 220 + i * 30);
    wrapText(tip, x + 84, y + 220 + i * 30, w - 150, 22);
  });
  drawButton(x + 50, y + 372, 252, 54, 'TOW AGAIN (R)', () => startLevel(app.levelIndex), true);
  drawButton(x + w - 302, y + 372, 252, 54, 'SELECT VALLEY', () => { app.screen = 'select'; });
}

function wrapTextCentered(text, cx, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, cx, ly);
      line = word;
      ly += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, cx, ly);
}

function drawFlightButtons(width, height) {
  // Mouse-first controls so the game is playable without a keyboard too.
  if (app.state.phase === 'tow') {
    const ready = app.state.alignment >= 78;
    drawButton(width - 252, height - 186, 220, 52,
      ready ? '⬇ DROP RUNWAY!' : '⬇ DROP RUNWAY', doRelease, ready);
  } else if (app.state.phase === 'anchored') {
    drawButton(width - 252, height - 186, 220, 52, '↺ RE-TOW (T)', doRetow, false);
  }
  drawButton(width - 132, 16, 116, 42, '❚❚ PAUSE', () => { app.screen = 'paused'; });
  if (app.autopilot) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6ef2ff';
    ctx.font = '900 15px system-ui, sans-serif';
    ctx.fillText('AUTOPILOT DEMO — G TO TAKE THE STICK', width / 2, 160);
  }
}

// ---------- main loop ----------

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function backdropState() {
  if (!app.state) {
    const shot = makeShotState(1);
    app.levelIndex = shot.levelIndex;
    app.state = shot.state;
    app.assets = assetsFor(app.state.level);
  }
  return app.state;
}

let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = now;
  const width = window.innerWidth;
  const height = window.innerHeight;
  buttons = [];

  if (!app.frozen) app.time += dt;
  const renderTime = app.renderTime !== null ? app.renderTime : app.time;

  if (app.screen === 'playing' && app.state && !app.frozen) {
    const subSteps = 2;
    for (let i = 0; i < subSteps; i++) {
      const input = app.autopilot
        ? autopilotInput(app.state, app.autopilotMemory)
        : currentInput();
      const phaseBefore = app.state.phase;
      stepFlight(app.state, input, dt / subSteps);
      if (phaseBefore !== 'rollout' && app.state.phase === 'rollout') {
        sound.touchdownThud(app.state.touchdown && app.state.touchdown.sink > 5.5);
      }
      if (phaseBefore !== 'crashed' && app.state.phase === 'crashed') sound.crashNoise();
    }
    // Camera heading lags the nose a little, like a chase plane would.
    const camErr = angleWrap(app.state.heading - (app.state.camHeading ?? app.state.heading));
    app.state.camHeading = (app.state.camHeading ?? app.state.heading) + camErr * Math.min(1, 3.4 * dt);
    sound.updateFlight(app.state, true);

    if (app.state.phase === 'landed' || app.state.phase === 'crashed' || app.state.phase === 'field') {
      app.endTimer += dt;
      if (app.endTimer > 1.35) {
        if (app.state.phase === 'landed') {
          const score = finalScore(app.state);
          const id = app.state.level.id;
          app.progress.stars[id] = Math.max(app.progress.stars[id] || 0, score.stars);
          app.progress.best[id] = Math.max(app.progress.best[id] || 0, score.total);
          saveProgress();
          if (!app.loggedFlight) {
            app.loggedFlight = true;
            const { newly } = recordFlight(app.state, score, app.dropSnapshot);
            queueBadgeToasts(newly);
          }
          sound.winArpeggio();
          app.screen = 'win';
          setStatus(`Landed on your runway. ${score.stars} stars, ${score.total} points.`);
        } else {
          app.screen = 'fail';
          setStatus(app.state.message);
        }
        app.endTimer = 0;
      }
    }
  } else {
    sound.updateFlight(app.state || { throttle: 0, speed: 0, warning: '', phase: '', alignment: 0 }, false);
  }

  const state = backdropState();
  drawScene(ctx, state, app.assets, width, height, renderTime);
  drawLivingSky(ctx, state, width, height, renderTime);

  if (app.screen === 'playing' || app.screen === 'paused') {
    drawFlightHud(ctx, state, width, height, renderTime, true);
    drawCoach(ctx, state, width, height, renderTime);
    drawPendulumGauge(ctx, state, width, height, renderTime);
    drawBadgeToasts(ctx, width, height, renderTime);
    if (app.screen === 'playing') drawFlightButtons(width, height);
    if (app.screen === 'paused') drawPauseScreen(width, height);
  } else if (app.screen === 'title') {
    drawTitleScreen(width, height);
  } else if (app.screen === 'select') {
    drawSelectScreen(width, height);
    drawBriefingCard(ctx, LEVELS[app.levelIndex], width, height, renderTime);
  } else if (app.screen === 'help') {
    drawHelpScreen(width, height);
  } else if (app.screen === 'win') {
    drawWinScreen(width, height);
  } else if (app.screen === 'fail') {
    drawFailScreen(width, height);
  }
}

// Screenshot presets freeze a real moment of the game for the dossier.
const shot = shotFromQuery(window.location.search);
if (shot) {
  const preset = makeShotState(shot);
  app.levelIndex = preset.levelIndex;
  app.state = preset.state;
  app.assets = assetsFor(preset.state.level);
  app.screen = preset.screen;
  app.frozen = true;
  app.renderTime = preset.renderTime;
  app.time = preset.renderTime;
} else {
  backdropState();
  app.screen = 'title';
}

// Exposed for automated play-testing in a headless browser.
window.__towTheRunway = {
  app,
  startLevel,
  doRelease,
  doRetow,
  LEVELS,
};

requestAnimationFrame(frame);
