// Chase-camera renderer: pseudo-3D projection over a procedural valley.
// The aircraft stays large and centred, the towed runway swings behind it
// on its cable, and the beacon ring waits ahead over recognisable terrain.

import { clamp, lerp, angleWrap, headingVector, rightVector, hashNoise, smoothNoise } from './rng.js';
import { DEG, levelWind } from './levels.js';
import { terrainHeight, riverCenterX } from './world.js';
import { RUNWAY_LENGTH, RUNWAY_WIDTH } from './physics.js';

export function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixColor(a, b, t) {
  const ca = hexRgb(a);
  const cb = hexRgb(b);
  const r = Math.round(lerp(ca[0], cb[0], t));
  const g = Math.round(lerp(ca[1], cb[1], t));
  const bl = Math.round(lerp(ca[2], cb[2], t));
  return `rgb(${r},${g},${bl})`;
}

export function makeView(state, width, height, time) {
  const camHeading = state.camHeading !== undefined ? state.camHeading : state.heading;
  const f = headingVector(camHeading);
  return {
    width, height, time,
    cx: width / 2,
    cy: height * 0.46,
    focal: height * 1.06,
    camX: state.x - f.x * 62,
    camY: state.y - f.y * 62,
    camAlt: state.alt + 19,
    camHeading,
    forward: f,
    right: rightVector(camHeading),
    level: state.level,
    palette: state.level.palette,
  };
}

export function projectPoint(view, x, y, alt) {
  const dx = x - view.camX;
  const dy = y - view.camY;
  const depth = dx * view.forward.x + dy * view.forward.y;
  const side = dx * view.right.x + dy * view.right.y;
  if (depth < 6) return null;
  const up = (alt - view.camAlt) + depth * 0.105;
  return {
    x: view.cx + (view.focal * side) / depth,
    y: view.cy - (view.focal * up) / depth,
    depth,
    scale: view.focal / depth,
  };
}

function polygon(ctx, points, fill) {
  if (points.length < 3 || points.some((p) => !p)) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawSky(ctx, view) {
  const p = view.palette;
  const grad = ctx.createLinearGradient(0, 0, 0, view.height * 0.72);
  grad.addColorStop(0, p.skyTop);
  grad.addColorStop(0.55, p.skyMid);
  grad.addColorStop(1, p.horizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, view.width, view.height);

  if (p.night > 0.4) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 170; i++) {
      const sx = ((hashNoise(i * 3 + 1) * 1.4 - view.camHeading * 0.12) % 1 + 1) % 1;
      const sy = hashNoise(i * 7 + 2) * 0.52;
      const tw = 0.5 + hashNoise(i) * 1.4;
      ctx.globalAlpha = (0.35 + hashNoise(i * 13) * 0.65) * p.night;
      ctx.fillRect(sx * view.width, sy * view.height, tw, tw);
    }
    ctx.globalAlpha = 1;
  }

  // Sun or moon, placed by azimuth so turning the plane moves it honestly.
  const sunAz = p.sunAzimuthDeg * DEG;
  const rel = angleWrap(sunAz - view.camHeading);
  if (Math.abs(rel) < 1.25) {
    const sx = view.cx + Math.tan(rel) * view.focal;
    const sy = view.cy - p.sunHeight * view.height * 0.62;
    const radius = p.night > 0.8 ? 30 : 42;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, radius * 4.2);
    glow.addColorStop(0, p.sun);
    glow.addColorStop(0.25, 'rgba(255,240,200,0.35)');
    glow.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - radius * 4.2, sy - radius * 4.2, radius * 8.4, radius * 8.4);
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fillStyle = p.sun;
    ctx.fill();
    if (p.night > 0.8) {
      ctx.beginPath();
      ctx.arc(sx + 13, sy - 7, radius * 0.86, 0, Math.PI * 2);
      ctx.fillStyle = p.skyTop;
      ctx.globalAlpha = 0.55;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

export function drawBackdropMountains(ctx, view) {
  const p = view.palette;
  const horizonY = view.cy - view.focal * 0.105 + 26;
  const layers = [
    { color: p.farMountain, amp: 150, base: horizonY + 8, freq: 2.6, seed: 40 },
    { color: p.nearMountain, amp: 96, base: horizonY + 34, freq: 4.1, seed: 90 },
  ];
  for (const layer of layers) {
    ctx.beginPath();
    ctx.moveTo(-4, view.height);
    for (let sx = -4; sx <= view.width + 8; sx += 16) {
      const ang = view.camHeading + (sx - view.cx) / view.focal;
      const peak = smoothNoise(ang * layer.freq + layer.seed) * 0.72
        + smoothNoise(ang * layer.freq * 2.7 + layer.seed * 2) * 0.28;
      const y = layer.base - peak * layer.amp * (view.height / 720);
      ctx.lineTo(sx, y);
      if (peak > 0.78 && layer.amp > 120) {
        ctx.lineTo(sx + 5, y + 12);
        ctx.lineTo(sx + 10, y + 2);
      }
    }
    ctx.lineTo(view.width + 4, view.height);
    ctx.closePath();
    ctx.fillStyle = layer.color;
    ctx.globalAlpha = 0.82;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

export function drawClouds(ctx, view, clouds) {
  const p = view.palette;
  const sorted = clouds
    .map((c) => ({ c, pt: projectPoint(view, c.x, c.y, c.alt) }))
    .filter((e) => e.pt && e.pt.depth > 260 && e.pt.depth < 5200)
    .sort((a, b) => b.pt.depth - a.pt.depth);
  for (const { c, pt } of sorted) {
    const w = clamp(c.size * pt.scale, 24, 430);
    const h = w * 0.24;
    if (pt.x < -w || pt.x > view.width + w || pt.y < -80 || pt.y > view.height * 0.62) continue;
    ctx.fillStyle = p.cloud;
    ctx.globalAlpha = (p.night > 0.7 ? 0.32 : 0.78) * clamp(1.25 - pt.depth / 5200, 0.25, 1);
    for (let i = 0; i < 5; i++) {
      const ox = (hashNoise(c.size + i * 9) - 0.5) * w * 0.85;
      const oy = (hashNoise(c.size + i * 4) - 0.5) * h * 0.7;
      ctx.beginPath();
      ctx.ellipse(pt.x + ox, pt.y + oy, w * (0.24 + hashNoise(i + c.tone * 8) * 0.16), h * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

const TERRAIN_ROWS = [24, 38, 56, 80, 110, 148, 196, 256, 330, 422, 536, 676, 848, 1058, 1318, 1638, 2028, 2498, 3048];
const TERRAIN_COLS = 25;

function terrainColor(view, height, depth, slope) {
  const p = view.palette;
  let color;
  if (height < 62) color = mixColor(p.groundLow, p.groundMid, clamp(height / 62, 0, 1));
  else if (height < 190) color = mixColor(p.groundMid, p.groundHigh, (height - 62) / 128);
  else if (height < 360) color = mixColor(p.groundHigh, p.rock, (height - 190) / 170);
  else color = mixColor(p.rock, p.snow, clamp((height - 360) / 260, 0, 1));
  const shade = clamp(1 - slope * 0.5 + Math.sin(height * 0.075) * 0.045, 0.6, 1.14);
  const fogT = clamp((depth - 700) / 2600, 0, 0.78);
  const rgb = color.match(/\d+/g).map(Number);
  const fog = hexRgb(p.fog);
  const r = Math.round(lerp(rgb[0] * shade, fog[0], fogT));
  const g = Math.round(lerp(rgb[1] * shade, fog[1], fogT));
  const b = Math.round(lerp(rgb[2] * shade, fog[2], fogT));
  return `rgb(${clamp(r, 0, 255)},${clamp(g, 0, 255)},${clamp(b, 0, 255)})`;
}

export function drawTerrain(ctx, view) {
  const level = view.level;
  const grid = [];
  for (const depth of TERRAIN_ROWS) {
    const row = [];
    for (let ci = 0; ci < TERRAIN_COLS; ci++) {
      const frac = (ci / (TERRAIN_COLS - 1) - 0.5) * 2.9;
      const lat = frac * depth * 0.92;
      const x = view.camX + view.forward.x * depth + view.right.x * lat;
      const y = view.camY + view.forward.y * depth + view.right.y * lat;
      const h = terrainHeight(level, x, y);
      row.push({ pt: projectPoint(view, x, y, h), h, depth, x, y });
    }
    grid.push(row);
  }
  for (let ri = grid.length - 2; ri >= 0; ri--) {
    for (let ci = 0; ci < TERRAIN_COLS - 1; ci++) {
      const a = grid[ri][ci];
      const b = grid[ri][ci + 1];
      const c = grid[ri + 1][ci + 1];
      const d = grid[ri + 1][ci];
      if (!a.pt || !b.pt || !c.pt || !d.pt) continue;
      if (Math.max(a.pt.y, b.pt.y, c.pt.y, d.pt.y) < -60) continue;
      if (Math.min(a.pt.y, b.pt.y, c.pt.y, d.pt.y) > view.height + 80) continue;
      const avgH = (a.h + b.h + c.h + d.h) / 4;
      const slope = clamp(Math.abs(c.h - a.h) / Math.max(30, c.depth - a.depth), 0, 1.4);
      const checker = ((ri + ci) % 2) * 0.016;
      let fill = terrainColor(view, avgH, (a.depth + c.depth) / 2, slope + checker);
      if (avgH < 82) {
        // Cultivated field patches on the valley floor.
        const patch = hashNoise(Math.floor(a.x / 210) * 31 + Math.floor(a.y / 210) * 57 + view.level.seed);
        if (patch > 0.55) {
          const patchColor = patch > 0.8 ? '#c9b458' : '#86b84e';
          const fogT = clamp(((a.depth + c.depth) / 2 - 700) / 2600, 0, 0.78);
          fill = mixColor(patchColor, view.palette.fog, fogT);
          if (view.palette.night > 0.5) fill = mixColor('#1d3a2c', patchColor, 0.24);
        }
      }
      polygon(ctx, [a.pt, b.pt, c.pt, d.pt], fill);
      ctx.strokeStyle = fill;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}

export function drawRiver(ctx, view) {
  const level = view.level;
  const p = view.palette;
  let prev = null;
  for (const depth of TERRAIN_ROWS) {
    const centerY = view.camY + view.forward.y * depth;
    const rx = riverCenterX(level, centerY);
    const ground = terrainHeight(level, rx, centerY);
    const left = projectPoint(view, rx - 80, centerY, ground + 2.5);
    const right = projectPoint(view, rx + 80, centerY, ground + 2.5);
    const mid = projectPoint(view, rx, centerY, ground + 3);
    if (prev && left && right && prev.left && prev.right && depth < 2600) {
      polygon(ctx, [prev.left, prev.right, right, left], mixColor(p.river, p.fog, clamp(depth / 3400, 0, 0.6)));
      if (prev.mid && mid) {
        ctx.beginPath();
        ctx.moveTo(prev.mid.x, prev.mid.y);
        ctx.lineTo(mid.x, mid.y);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = clamp(90 / depth, 0.6, 3);
        ctx.stroke();
      }
    }
    prev = { left, right, mid };
  }
}

export function drawTrees(ctx, view, trees) {
  const p = view.palette;
  const visible = [];
  for (const tree of trees) {
    const pt = projectPoint(view, tree.x, tree.y, terrainHeight(view.level, tree.x, tree.y));
    if (!pt || pt.depth < 34 || pt.depth > 1750) continue;
    if (pt.x < -40 || pt.x > view.width + 40 || pt.y < -30 || pt.y > view.height + 30) continue;
    visible.push({ tree, pt });
  }
  visible.sort((a, b) => b.pt.depth - a.pt.depth);
  for (const { tree, pt } of visible.slice(0, 340)) {
    const h = clamp(tree.h * pt.scale * 1.55, 3.5, 118);
    const w = h * 0.42;
    const fogT = clamp(pt.depth / 2200, 0, 0.65);
    const color = mixColor(p.tree, p.fog, fogT);
    ctx.fillStyle = mixColor('#4a3826', p.fog, fogT);
    ctx.fillRect(pt.x - w * 0.05, pt.y - h * 0.16, w * 0.1, h * 0.16);
    ctx.fillStyle = color;
    for (let tier = 0; tier < 3; tier++) {
      const ty = pt.y - h * (0.12 + tier * 0.27);
      const tw = w * (1 - tier * 0.24);
      ctx.beginPath();
      ctx.moveTo(pt.x - tw / 2, ty);
      ctx.lineTo(pt.x + tw / 2, ty);
      ctx.lineTo(pt.x, ty - h * 0.42);
      ctx.closePath();
      ctx.fill();
    }
  }
}

export function drawHouses(ctx, view, houses) {
  const p = view.palette;
  const visible = houses
    .map((house) => ({
      house,
      pt: projectPoint(view, house.x, house.y, terrainHeight(view.level, house.x, house.y)),
    }))
    .filter((e) => e.pt && e.pt.depth > 110 && e.pt.depth < 2400)
    .sort((a, b) => b.pt.depth - a.pt.depth);
  for (const { house, pt } of visible) {
    const w = clamp(house.w * pt.scale, 2, 62);
    const h = clamp(house.h * pt.scale, 2, 62);
    if (pt.x < -w || pt.x > view.width + w || pt.y > view.height + 20) continue;
    const fogT = clamp(pt.depth / 2600, 0, 0.6);
    ctx.fillStyle = mixColor(p.night > 0.5 ? '#3a4152' : '#e8ddc8', p.fog, fogT);
    ctx.fillRect(pt.x - w / 2, pt.y - h, w, h);
    ctx.beginPath();
    ctx.moveTo(pt.x - w * 0.62, pt.y - h);
    ctx.lineTo(pt.x + w * 0.62, pt.y - h);
    ctx.lineTo(pt.x, pt.y - h * 1.55);
    ctx.closePath();
    ctx.fillStyle = mixColor('#8a4a3a', p.fog, fogT);
    ctx.fill();
    if (w > 9) {
      const lit = p.night > 0.25 || house.lit > 0.72;
      ctx.fillStyle = lit ? 'rgba(255,205,110,0.95)' : 'rgba(40,60,80,0.8)';
      const ww = Math.max(1.6, w * 0.14);
      ctx.fillRect(pt.x - w * 0.3, pt.y - h * 0.72, ww, ww * 1.25);
      ctx.fillRect(pt.x + w * 0.14, pt.y - h * 0.72, ww, ww * 1.25);
      if (lit && p.night > 0.5) {
        ctx.fillStyle = 'rgba(255,190,90,0.16)';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y - h * 0.5, w * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

export function drawBeaconRing(ctx, view, state) {
  const towing = state.phase === 'tow';
  const level = state.level;
  const wind = levelWind(level);
  const center = { x: level.beacon.x, y: level.beacon.y, alt: level.beacon.alt + 52 };
  const right = rightVector(wind.fromHeading);
  const groundAlt = terrainHeight(level, level.beacon.x, level.beacon.y);

  // Light pillar from the valley floor to the ring.
  const base = projectPoint(view, level.beacon.x, level.beacon.y, groundAlt);
  const top = projectPoint(view, center.x, center.y, center.alt + 60);
  if (towing && base && top && base.depth < 4200) {
    const w = clamp(2600 / base.depth, 2, 26);
    const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
    grad.addColorStop(0, 'rgba(255,214,90,0.05)');
    grad.addColorStop(1, 'rgba(255,214,90,0.4)');
    ctx.fillStyle = grad;
    ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
  }

  // Ground target circle where the strip belongs.
  if (towing) {
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const pt = projectPoint(view,
      level.beacon.x + Math.sin(a) * 120,
      level.beacon.y + Math.cos(a) * 120,
      groundAlt + 3);
    if (!pt) continue;
    if (!started) { ctx.moveTo(pt.x, pt.y); started = true; } else ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = 'rgba(255,214,90,0.55)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([9, 7]);
  ctx.stroke();
  ctx.setLineDash([]);
  }

  // The target ring itself, facing into the wind.
  const pulse = 1 + Math.sin(view.time * 2.4) * 0.035;
  const ringPoints = [];
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const pt = projectPoint(view,
      center.x + right.x * Math.cos(a) * 48 * pulse,
      center.y + right.y * Math.cos(a) * 48 * pulse,
      center.alt + Math.sin(a) * 48 * pulse);
    if (pt) ringPoints.push(pt);
  }
  if (towing && ringPoints.length > 8) {
    const depth = ringPoints[0].depth;
    ctx.beginPath();
    ringPoints.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
    ctx.strokeStyle = 'rgba(255,190,60,0.32)';
    ctx.lineWidth = clamp(5200 / depth, 3, 17);
    ctx.stroke();
    ctx.strokeStyle = '#ffd65a';
    ctx.lineWidth = clamp(1900 / depth, 1.6, 6);
    ctx.stroke();
    const c = projectPoint(view, center.x, center.y, center.alt);
    if (c && depth < 3000) {
      ctx.fillStyle = '#fff3c4';
      ctx.font = `700 ${clamp(9000 / depth, 10, 25)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('DROP ZONE', c.x, c.y - clamp(3400 / depth, 16, 58));
    }
  }

  // Windsock: the wind made visible, streaming downwind.
  const poleBase = { x: level.beacon.x + right.x * 95, y: level.beacon.y + right.y * 95 };
  const poleGround = terrainHeight(level, poleBase.x, poleBase.y);
  const poleTop = projectPoint(view, poleBase.x, poleBase.y, poleGround + 34);
  const poleFoot = projectPoint(view, poleBase.x, poleBase.y, poleGround);
  if (poleTop && poleFoot && poleTop.depth < 3000) {
    ctx.beginPath();
    ctx.moveTo(poleFoot.x, poleFoot.y);
    ctx.lineTo(poleTop.x, poleTop.y);
    ctx.strokeStyle = '#e8eef4';
    ctx.lineWidth = clamp(900 / poleTop.depth, 1, 3.4);
    ctx.stroke();
    const sockEnd = projectPoint(view,
      poleBase.x + wind.x * 4.6, poleBase.y + wind.y * 4.6, poleGround + 32.5);
    if (sockEnd) {
      ctx.beginPath();
      ctx.moveTo(poleTop.x, poleTop.y);
      ctx.lineTo(sockEnd.x, sockEnd.y);
      ctx.strokeStyle = '#ff7a2f';
      ctx.lineWidth = clamp(2600 / poleTop.depth, 2.4, 9);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }
}

function runwayCorners(pose) {
  const f = headingVector(pose.heading);
  const r = rightVector(pose.heading);
  const hl = RUNWAY_LENGTH / 2;
  const hw = RUNWAY_WIDTH / 2;
  return {
    f, r,
    nearLeft: { x: pose.x - f.x * hl - r.x * hw, y: pose.y - f.y * hl - r.y * hw },
    nearRight: { x: pose.x - f.x * hl + r.x * hw, y: pose.y - f.y * hl + r.y * hw },
    farRight: { x: pose.x + f.x * hl + r.x * hw, y: pose.y + f.y * hl + r.y * hw },
    farLeft: { x: pose.x + f.x * hl - r.x * hw, y: pose.y + f.y * hl - r.y * hw },
  };
}

export function drawGhostRunway(ctx, view, state) {
  if (state.phase !== 'tow') return;
  const wind = levelWind(state.level);
  const ghost = {
    x: state.level.beacon.x, y: state.level.beacon.y,
    alt: state.level.beacon.alt, heading: wind.fromHeading,
  };
  const c = runwayCorners(ghost);
  const pts = [c.nearLeft, c.nearRight, c.farRight, c.farLeft]
    .map((pt) => projectPoint(view, pt.x, pt.y, ghost.alt));
  if (pts.some((pt) => !pt) || pts[0].depth > 4200) return;
  polygon(ctx, pts, 'rgba(80,255,170,0.13)');
  ctx.beginPath();
  pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(110,255,190,0.85)';
  ctx.lineWidth = 2.2;
  ctx.setLineDash([10, 7]);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawRunwayStrip(ctx, view, state) {
  const pose = state.runway;
  if (!pose) return;
  const c = runwayCorners(pose);
  const alt = pose.alt;
  const corners = [c.nearLeft, c.nearRight, c.farRight, c.farLeft]
    .map((pt) => projectPoint(view, pt.x, pt.y, alt));
  if (corners.some((pt) => !pt)) return;
  const depth = Math.min(...corners.map((pt) => pt.depth));
  if (depth > 4600) return;
  const night = view.palette.night;

  // Floating supports: anchor balloons once dropped, thrusters while towed.
  for (const corner of [c.nearLeft, c.nearRight, c.farRight, c.farLeft]) {
    const deck = projectPoint(view, corner.x, corner.y, alt);
    const below = projectPoint(view, corner.x, corner.y, alt - 17);
    if (!deck || !below) continue;
    ctx.beginPath();
    ctx.moveTo(deck.x, deck.y);
    ctx.lineTo(below.x, below.y);
    ctx.strokeStyle = 'rgba(220,230,240,0.7)';
    ctx.lineWidth = clamp(700 / deck.depth, 0.8, 2.6);
    ctx.stroke();
    const bw = clamp(5200 / deck.depth, 3, 30);
    ctx.beginPath();
    ctx.ellipse(below.x, below.y, bw, bw * 0.52, 0, 0, Math.PI * 2);
    ctx.fillStyle = pose.anchored ? '#ff8c42' : '#37c8d9';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(below.x - bw * 0.3, below.y - bw * 0.18, bw * 0.34, bw * 0.18, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
  }

  // Deck with a glowing rim: the strip must read at a glance.
  polygon(ctx, corners, night > 0.6 ? '#232833' : '#2e333c');
  ctx.beginPath();
  corners.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(90,230,255,0.35)';
  ctx.lineWidth = clamp(4200 / depth, 3, 13);
  ctx.stroke();
  ctx.strokeStyle = '#aef3ff';
  ctx.lineWidth = clamp(1300 / depth, 1.2, 4);
  ctx.stroke();

  const at = (along, across, lift = 0.6) => projectPoint(view,
    pose.x + c.f.x * along + c.r.x * across,
    pose.y + c.f.y * along + c.r.y * across,
    alt + lift);

  // Threshold bars at both ends.
  ctx.fillStyle = '#f4f7fa';
  for (const endSign of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      const a = at(endSign * (RUNWAY_LENGTH / 2 - 16), i * 6.4 - 2.2);
      const b = at(endSign * (RUNWAY_LENGTH / 2 - 16), i * 6.4 + 2.2);
      const d = at(endSign * (RUNWAY_LENGTH / 2 - 34), i * 6.4 + 2.2);
      const e = at(endSign * (RUNWAY_LENGTH / 2 - 34), i * 6.4 - 2.2);
      polygon(ctx, [a, b, d, e], '#f4f7fa');
    }
  }
  // Centreline dashes and touchdown zone.
  for (let along = -RUNWAY_LENGTH / 2 + 48; along < RUNWAY_LENGTH / 2 - 40; along += 34) {
    polygon(ctx, [at(along, -1.1), at(along, 1.1), at(along + 17, 1.1), at(along + 17, -1.1)], 'rgba(255,255,255,0.92)');
  }
  for (const side of [-1, 1]) {
    polygon(ctx, [
      at(-RUNWAY_LENGTH / 2 + 58, side * 8 - 1.6), at(-RUNWAY_LENGTH / 2 + 58, side * 8 + 1.6),
      at(-RUNWAY_LENGTH / 2 + 88, side * 8 + 1.6), at(-RUNWAY_LENGTH / 2 + 88, side * 8 - 1.6),
    ], '#ffd65a');
  }

  // Edge lights, end lights, and PAPI glide lights once anchored.
  const blink = Math.sin(view.time * 4.2) > 0;
  for (let along = -RUNWAY_LENGTH / 2; along <= RUNWAY_LENGTH / 2; along += 30) {
    for (const side of [-1, 1]) {
      const pt = at(along, side * (RUNWAY_WIDTH / 2 + 1.6), 1.4);
      if (!pt) continue;
      const r = clamp(1500 / pt.depth, 1.1, 5.2);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r * 2.1, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(140,240,255,0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#c9f7ff';
      ctx.fill();
    }
  }
  for (const [along, color] of [[-RUNWAY_LENGTH / 2, '#51ff8a'], [RUNWAY_LENGTH / 2, '#ff5545']]) {
    for (const side of [-1, 0, 1]) {
      const pt = at(along, side * RUNWAY_WIDTH * 0.36, 1.6);
      if (!pt) continue;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, clamp(1700 / pt.depth, 1.3, 5.6), 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
  if (pose.anchored) {
    for (let i = 0; i < 4; i++) {
      const pt = at(-RUNWAY_LENGTH / 2 + 52, -(RUNWAY_WIDTH / 2 + 7 + i * 3.4), 2);
      if (!pt) continue;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, clamp(1500 / pt.depth, 1.2, 5), 0, Math.PI * 2);
      ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4438';
      ctx.fill();
    }
    if (blink) {
      const pt = at(0, 0, 7);
      if (pt) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, clamp(2000 / pt.depth, 1.6, 6.5), 0, Math.PI * 2);
        ctx.fillStyle = '#ffe27a';
        ctx.fill();
      }
    }
  }

  // Runway designator from its heading, painted near the threshold.
  const labelPt = at(-RUNWAY_LENGTH / 2 + 108, 0, 1);
  if (labelPt && labelPt.depth < 1500) {
    const designator = String(Math.round(((pose.heading / DEG) % 360 + 360) % 360 / 10) || 36).padStart(2, '0');
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `800 ${clamp(8200 / labelPt.depth, 8, 30)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(designator, labelPt.x, labelPt.y);
  }
}

export function aircraftScreenPose(view, state) {
  const s = view.width / 1280;
  return {
    x: view.cx + Math.sin(state.bank) * 26 * s,
    y: view.height * 0.615 - clamp(state.climbRate, -10, 10) * 2.1 * s,
    s,
  };
}

// The towed strip trails behind and below the tug, between the chase
// camera and the aircraft. It is framed in the foreground — swinging
// side to side with the pendulum — so the mechanism is always on screen:
// a glowing runway strip on a cable, waiting to be dropped.
export function towedStripScreenPose(view, state) {
  const s = view.width / 1280;
  const swing = state.swing;
  return {
    s,
    cx: view.cx - Math.sin(swing) * 348 * s,
    cy: view.height * 0.672,
    tilt: -swing * 0.44,
    halfLen: 90 * s,
    nearHalfW: 76 * s,
    farHalfW: 31 * s,
  };
}

export function drawTowedRunwayForeground(ctx, view, state) {
  if (state.phase !== 'tow') return;
  const pose = towedStripScreenPose(view, state);
  const { s } = pose;
  const axis = { x: Math.sin(pose.tilt), y: -Math.cos(pose.tilt) };
  const perp = { x: Math.cos(pose.tilt), y: Math.sin(pose.tilt) };
  const at = (t, across) => {
    const along = -pose.halfLen + t * pose.halfLen * 2;
    const halfW = pose.nearHalfW + (pose.farHalfW - pose.nearHalfW) * t;
    return {
      x: pose.cx + axis.x * along + perp.x * across * halfW,
      y: pose.cy + axis.y * along + perp.y * across * halfW,
    };
  };
  const corners = [at(0, -1), at(0, 1), at(1, 1), at(1, -1)];

  // Shadow on the valley far below, then anchor balloons at the corners.
  ctx.beginPath();
  ctx.ellipse(pose.cx + 26 * s, pose.cy + 118 * s, 120 * s, 17 * s, pose.tilt, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(6,20,14,0.28)';
  ctx.fill();
  for (const corner of corners) {
    ctx.beginPath();
    ctx.moveTo(corner.x, corner.y);
    ctx.lineTo(corner.x, corner.y + 24 * s);
    ctx.strokeStyle = 'rgba(220,230,240,0.75)';
    ctx.lineWidth = 1.6 * s;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(corner.x, corner.y + 33 * s, 17 * s, 10 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#37c8d9';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(corner.x - 5 * s, corner.y + 29 * s, 6 * s, 3.4 * s, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fill();
  }

  // Deck with glowing rim.
  polygon(ctx, corners, view.palette.night > 0.6 ? '#232833' : '#2e333c');
  ctx.beginPath();
  corners.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
  ctx.closePath();
  ctx.strokeStyle = 'rgba(90,230,255,0.4)';
  ctx.lineWidth = 9 * s;
  ctx.stroke();
  ctx.strokeStyle = '#aef3ff';
  ctx.lineWidth = 2.6 * s;
  ctx.stroke();

  // Threshold bars, centreline dashes, touchdown zone.
  for (const t0 of [0.035, 0.9]) {
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.34;
      polygon(ctx, [at(t0, a - 0.11), at(t0, a + 0.11), at(t0 + 0.065, a + 0.11), at(t0 + 0.065, a - 0.11)], '#f4f7fa');
    }
  }
  for (let t = 0.16; t < 0.86; t += 0.115) {
    polygon(ctx, [at(t, -0.045), at(t, 0.045), at(t + 0.06, 0.045), at(t + 0.06, -0.045)], 'rgba(255,255,255,0.94)');
  }
  for (const side of [-0.42, 0.42]) {
    polygon(ctx, [at(0.2, side - 0.07), at(0.2, side + 0.07), at(0.31, side + 0.07), at(0.31, side - 0.07)], '#ffd65a');
  }

  // Edge lights and threshold/end lights.
  for (let t = 0; t <= 1.001; t += 0.1) {
    for (const side of [-1.07, 1.07]) {
      const pt = at(t, side);
      const r = (5.2 - t * 2.4) * s;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r * 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(140,240,255,0.25)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#c9f7ff';
      ctx.fill();
    }
  }
  for (const [t, color] of [[0, '#51ff8a'], [1, '#ff5545']]) {
    for (const side of [-0.72, 0, 0.72]) {
      const pt = at(t, side);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.6 * s, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  // Designator painted by the near threshold.
  const label = at(0.42, 0);
  const designator = String(Math.round(((state.runway.heading / DEG) % 360 + 360) % 360 / 10) || 36).padStart(2, '0');
  ctx.save();
  ctx.translate(label.x, label.y);
  ctx.rotate(pose.tilt);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '800 ' + Math.round(30 * s) + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(designator, 0, 10 * s);
  ctx.restore();
}

export function drawTowCable(ctx, view, state) {
  if (state.phase !== 'tow' || !state.runway) return;
  const pose = aircraftScreenPose(view, state);
  const strip = towedStripScreenPose(view, state);
  const hitch = {
    x: strip.cx - Math.sin(strip.tilt) * strip.halfLen,
    y: strip.cy + Math.cos(strip.tilt) * strip.halfLen,
  };
  const tailX = pose.x;
  const tailY = pose.y + 62 * pose.s;
  const sagX = (tailX + hitch.x) / 2;
  const sagY = Math.max(tailY, hitch.y) + 30 * pose.s + Math.abs(state.swing) * 22 * pose.s;
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.quadraticCurveTo(sagX, sagY, hitch.x, hitch.y);
  ctx.strokeStyle = 'rgba(20,26,34,0.88)';
  ctx.lineWidth = 3.6 * pose.s;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tailX, tailY - 1.5 * pose.s);
  ctx.quadraticCurveTo(sagX, sagY - 1.5 * pose.s, hitch.x, hitch.y - 1.5 * pose.s);
  ctx.strokeStyle = 'rgba(255,214,90,0.95)';
  ctx.lineWidth = 1.6 * pose.s;
  ctx.setLineDash([7 * pose.s, 5 * pose.s]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(hitch.x, hitch.y, 5.5 * pose.s, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd65a';
  ctx.fill();
}

export function drawAircraftChase(ctx, view, state) {
  const pose = aircraftScreenPose(view, state);
  const { s } = pose;
  const night = view.palette.night;

  // Landing-light beam reaching ahead of the tug.
  if (night > 0.2 || state.phase === 'anchored') {
    const beam = ctx.createLinearGradient(pose.x, pose.y, view.cx, view.cy - 30 * s);
    beam.addColorStop(0, 'rgba(255,244,200,0.34)');
    beam.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.beginPath();
    ctx.moveTo(pose.x - 26 * s, pose.y + 8 * s);
    ctx.lineTo(view.cx - 150 * s, view.cy - 6 * s);
    ctx.lineTo(view.cx + 150 * s, view.cy - 6 * s);
    ctx.lineTo(pose.x + 26 * s, pose.y + 8 * s);
    ctx.closePath();
    ctx.fillStyle = beam;
    ctx.fill();
  }

  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(state.bank * 0.82);
  ctx.scale(s, s);

  // Pusher propeller disc behind the fuselage.
  ctx.beginPath();
  ctx.arc(0, 2, 63, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(210,225,238,0.13)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(230,240,248,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const propAngle = view.time * (9 + state.throttle * 26);
  ctx.strokeStyle = 'rgba(40,48,58,0.55)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = propAngle + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 12, 2 + Math.sin(a) * 12);
    ctx.lineTo(Math.cos(a) * 59, 2 + Math.sin(a) * 59);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';

  // Main wing, orange tips, aileron lines, lit nav lights.
  const wingGrad = ctx.createLinearGradient(-215, 0, 215, 0);
  wingGrad.addColorStop(0, '#ff7a2f');
  wingGrad.addColorStop(0.14, '#eef3f8');
  wingGrad.addColorStop(0.5, '#cfdce8');
  wingGrad.addColorStop(0.86, '#eef3f8');
  wingGrad.addColorStop(1, '#ff7a2f');
  ctx.beginPath();
  ctx.moveTo(-218, 4);
  ctx.lineTo(-72, -13);
  ctx.lineTo(72, -13);
  ctx.lineTo(218, 4);
  ctx.lineTo(210, 17);
  ctx.lineTo(72, 8);
  ctx.lineTo(-72, 8);
  ctx.lineTo(-210, 17);
  ctx.closePath();
  ctx.fillStyle = wingGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,42,56,0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-196, 10);
  ctx.lineTo(-84, 2);
  ctx.moveTo(196, 10);
  ctx.lineTo(84, 2);
  ctx.strokeStyle = 'rgba(30,42,56,0.35)';
  ctx.stroke();
  for (const [x, color] of [[-214, '#ff3b30'], [214, '#2eff7a']]) {
    ctx.beginPath();
    ctx.arc(x, 10, 11, 0, Math.PI * 2);
    ctx.fillStyle = color === '#ff3b30' ? 'rgba(255,59,48,0.28)' : 'rgba(46,255,122,0.28)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, 10, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  if (Math.sin(view.time * 5.2) > 0.72) {
    ctx.beginPath();
    ctx.arc(0, -64, 13, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fill();
  }

  // Tailplane and fin with the tow-company stripe.
  ctx.beginPath();
  ctx.moveTo(-92, 47);
  ctx.lineTo(-30, 39);
  ctx.lineTo(30, 39);
  ctx.lineTo(92, 47);
  ctx.lineTo(86, 57);
  ctx.lineTo(-86, 57);
  ctx.closePath();
  ctx.fillStyle = '#dbe6f0';
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,42,56,0.4)';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-7, 34);
  ctx.lineTo(-4, -58);
  ctx.quadraticCurveTo(0, -70, 9, -62);
  ctx.lineTo(16, 34);
  ctx.closePath();
  ctx.fillStyle = '#ff7a2f';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-5, -34);
  ctx.lineTo(12, -38);
  ctx.lineTo(14, -18);
  ctx.lineTo(-4, -14);
  ctx.closePath();
  ctx.fillStyle = '#173a5e';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('T', 4, -22);

  // Fuselage, canopy glass, exhausts and the tow winch.
  const bodyGrad = ctx.createLinearGradient(-48, 0, 48, 0);
  bodyGrad.addColorStop(0, '#9fb4c6');
  bodyGrad.addColorStop(0.32, '#f2f6fa');
  bodyGrad.addColorStop(0.62, '#d7e3ee');
  bodyGrad.addColorStop(1, '#8ba3b8');
  ctx.beginPath();
  ctx.ellipse(0, 4, 47, 64, 0, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,42,56,0.5)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -26, 30, 34, 0, 0, Math.PI * 2);
  const glass = ctx.createLinearGradient(-26, -56, 26, 4);
  glass.addColorStop(0, '#bfe6ff');
  glass.addColorStop(0.45, '#2c6ea8');
  glass.addColorStop(1, '#123a5e');
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-11, -40, 9, 17, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-44, 22);
  ctx.quadraticCurveTo(0, 34, 44, 22);
  ctx.strokeStyle = '#ff7a2f';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#173a5e';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('TOW-1', 0, 52);
  for (const x of [-24, 24]) {
    ctx.beginPath();
    ctx.ellipse(x, 62, 8, 5.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#222a33';
    ctx.fill();
    if (state.throttle > 0.55) {
      ctx.beginPath();
      ctx.ellipse(x, 70, 5, 9 + state.throttle * 8, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,150,60,0.5)';
      ctx.fill();
    }
  }
  // Winch drum where the cable leaves the tail.
  ctx.beginPath();
  ctx.arc(0, 66, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#2c3642';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 66, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd65a';
  ctx.fill();

  ctx.restore();
}

export function drawWeather(ctx, view, state) {
  const storm = state.level.id === 'storm-gate';
  if (!storm) return;
  ctx.strokeStyle = 'rgba(205,225,240,0.4)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i < 150; i++) {
    const seed = hashNoise(i * 31);
    const x = ((seed * 1.3 + view.time * 0.14) % 1) * view.width;
    const y = ((hashNoise(i * 17) + view.time * 0.85) % 1) * view.height;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 9, y + 24);
  }
  ctx.stroke();
  const cycle = view.time % 7;
  if (cycle < 0.16) {
    ctx.fillStyle = `rgba(230,240,255,${0.24 * (1 - cycle / 0.16)})`;
    ctx.fillRect(0, 0, view.width, view.height);
    const boltSeed = Math.floor(view.time / 7);
    let bx = view.width * (0.18 + hashNoise(boltSeed * 7) * 0.6);
    let by = 0;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    for (let i = 0; i < 7; i++) {
      bx += (hashNoise(boltSeed * 13 + i) - 0.5) * 90;
      by += view.height * 0.075;
      ctx.lineTo(bx, by);
    }
    ctx.strokeStyle = 'rgba(255,255,220,0.95)';
    ctx.lineWidth = 3.4;
    ctx.stroke();
  }
}

export function drawScene(ctx, state, assets, width, height, time) {
  const view = makeView(state, width, height, time);
  drawSky(ctx, view);
  drawBackdropMountains(ctx, view);
  drawClouds(ctx, view, assets.clouds);
  drawTerrain(ctx, view);
  drawRiver(ctx, view);
  drawGhostRunway(ctx, view, state);
  drawBeaconRing(ctx, view, state);
  drawHouses(ctx, view, assets.houses);
  drawTrees(ctx, view, assets.trees);
  if (state.phase !== 'tow') drawRunwayStrip(ctx, view, state);
  drawTowedRunwayForeground(ctx, view, state);
  drawTowCable(ctx, view, state);
  drawAircraftChase(ctx, view, state);
  drawWeather(ctx, view, state);
  return view;
}
