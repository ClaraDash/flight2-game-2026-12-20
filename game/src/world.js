// Procedural valley terrain: a river floor between pine ridges, villages
// that have never had an airfield, and the beacon that marks where the
// towed runway has to go. The valley centreline bends from the start
// toward the beacon, so the terrain itself leads the pilot in.
// Pure functions, shared by physics and rendering.

import { makeRng, smoothNoise, clamp } from './rng.js';

export function valleyCenterX(level, y) {
  const t = clamp((y + 350) / (level.beacon.y + 350), 0, 1);
  const bend = t * t * (3 - 2 * t);
  return level.beacon.x * bend
    + Math.sin(y * 0.00085 + level.seed * 0.01) * 170 * (1 - t * 0.6);
}

export function riverCenterX(level, y) {
  return valleyCenterX(level, y)
    + Math.sin(y * 0.0021 + level.seed * 0.03) * 80;
}

export function terrainHeight(level, x, y) {
  const valley = Math.abs(x - valleyCenterX(level, y));
  const wall = Math.pow(clamp(valley / level.valleyWidth, 0, 2.6), 2.1);
  const ridge = smoothNoise(y * 0.0016 + level.seed) * 80
    + smoothNoise((x + y) * 0.004 + level.seed * 2) * 40;
  const floor = 24 + smoothNoise(y * 0.003 + level.seed * 3) * 20
    + smoothNoise(x * 0.01 + y * 0.006) * 6;
  const riverCut = Math.exp(-Math.pow((x - riverCenterX(level, y)) / 95, 2)) * 12;
  return floor + wall * 265 * level.terrainAmp
    + ridge * clamp(valley / 700, 0, 1) - riverCut;
}

export function scatterTrees(level, count = 1550) {
  const rng = makeRng(level.seed * 7 + 13);
  const trees = [];
  for (let i = 0; i < count; i++) {
    const y = -900 + rng() * 4600;
    const side = rng() < 0.5 ? -1 : 1;
    const x = valleyCenterX(level, y) + side * (110 + Math.pow(rng(), 1.4) * 1500);
    trees.push({ x, y, h: 11 + rng() * 10, tone: rng() });
  }
  return trees;
}

export function villageHouses(level) {
  const rng = makeRng(level.seed * 11 + 5);
  const houses = [];
  const clusters = [
    { x: level.beacon.x + 330, y: level.beacon.y - 260 },
    { x: -260, y: 420 },
    { x: level.beacon.x - 520, y: level.beacon.y + 420 },
    { x: level.beacon.x * 0.4 + 380, y: level.beacon.y * 0.45 },
    { x: level.beacon.x - 240, y: level.beacon.y - 780 },
  ];
  for (const c of clusters) {
    const n = 9 + Math.floor(rng() * 6);
    for (let i = 0; i < n; i++) {
      houses.push({
        x: c.x + (rng() - 0.5) * 260,
        y: c.y + (rng() - 0.5) * 260,
        w: 14 + rng() * 16,
        h: 9 + rng() * 9,
        rot: rng() * Math.PI,
        lit: rng(),
      });
    }
  }
  return houses;
}

export function cloudField(level, count = 62) {
  const rng = makeRng(level.seed * 17 + 3);
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: (rng() - 0.5) * 7000,
      y: -1200 + rng() * 7000,
      alt: 520 + rng() * 320,
      size: 130 + rng() * 260,
      tone: rng(),
    });
  }
  return clouds;
}
