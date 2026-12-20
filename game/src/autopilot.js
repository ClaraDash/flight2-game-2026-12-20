// A patient autopilot used by the self-tests (and offered in-game as a
// demo): tow the strip to the beacon, wait for a green alignment, drop it,
// fly the circuit, and land on the runway it towed.

import { clamp, angleWrap, headingVector, rightVector } from './rng.js';
import { levelWind } from './levels.js';
import { terrainHeight, valleyCenterX } from './world.js';
import {
  CABLE_LENGTH, createFlight, stepFlight, releaseRunway, scoreAlignment,
  towedRunwayPose, runwayLocal,
} from './physics.js';

function steerToward(state, tx, ty, targetAlt, targetSpeed) {
  const desired = Math.atan2(tx - state.x, ty - state.y);
  const err = angleWrap(desired - state.heading);
  // Never steer into a ridge: climb over whatever is just ahead.
  const f = headingVector(state.heading);
  const aheadGround = Math.max(...[220, 480, 800].map((d) => terrainHeight(state.level, state.x + f.x * d, state.y + f.y * d) - d * 0.1));
  const safeAlt = Math.max(targetAlt, aheadGround + 95);
  const climbingOut = safeAlt > state.alt + 45;
  return {
    bank: clamp(err * 1.5, -1, 1),
    pitch: clamp((safeAlt - state.alt) * 0.045, -1, 1),
    throttleDelta: climbingOut ? 1 : clamp((targetSpeed - state.speed) * 0.12, -1, 1),
    headingError: err,
  };
}

export function autopilotInput(state, memory) {
  const level = state.level;
  const wind = levelWind(level);
  if (state.phase === 'tow') {
    // Put the plane one cable-length upwind of the beacon, nose into the
    // wind, so the strip trails straight onto the beacon behind it.
    const f = headingVector(wind.fromHeading);
    const px = level.beacon.x + f.x * CABLE_LENGTH;
    const py = level.beacon.y + f.y * CABLE_LENGTH;
    const dist = Math.hypot(px - state.x, py - state.y);
    const scored = scoreAlignment(state, towedRunwayPose(state));
    if (scored.total >= 80 && Math.abs(state.swingVel) < 0.22) {
      releaseRunway(state);
      memory.stage = 'circuit';
      memory.leg = 0;
    } else if (memory.stage !== 'loop' && dist < 120 && scored.total < 55) {
      // Overshot the drop point: loop around and tow it in again.
      memory.stage = 'loop';
      memory.until = state.time + 15;
    }
    if (memory.stage === 'loop') {
      if (state.time > memory.until) memory.stage = 'tow';
      return steerToward(state, px - f.x * 1000, py - f.y * 1000, level.beacon.alt + 110, 42);
    }
    return steerToward(state, px, py, level.beacon.alt + 21, dist > 700 ? 46 : 34);
  }
  if (state.phase === 'anchored' && state.runway) {
    const r = state.runway;
    const f = headingVector(r.heading);
    const right = rightVector(r.heading);
    // Circuit: climb out, run back down the valley (the low ground),
    // then turn onto the approach fix south of the strip.
    const legAlt = (x, y, base) => Math.max(base, terrainHeight(level, x, y) + 110);
    const legs = [
      { x: r.x + f.x * 330, y: r.y + f.y * 330, speed: 46 },
      { x: valleyCenterX(level, r.y - 1250), y: r.y - 1250, speed: 44 },
      { x: r.x - f.x * 1080, y: r.y - f.y * 1080, speed: 37 },
    ].map((leg, i) => ({ ...leg, alt: legAlt(leg.x, leg.y, r.alt + [250, 185, 105][i]) }));
    if (memory.stage !== 'final') {
      const leg = legs[Math.min(memory.leg || 0, legs.length - 1)];
      const dist = Math.hypot(leg.x - state.x, leg.y - state.y);
      if (dist < 300) {
        memory.leg = (memory.leg || 0) + 1;
        if (memory.leg >= legs.length) memory.stage = 'final';
      }
      return steerToward(state, leg.x, leg.y, leg.alt, leg.speed);
    }
    // Final: hold the centreline with a heading correction, sink on glide.
    const local = runwayLocal(state, state.x, state.y);
    const remaining = Math.max(0, -(local.along + 30));
    const glideAlt = r.alt + 2 + remaining * 0.082;
    const desired = r.heading - clamp(local.across / 240, -0.55, 0.55);
    const err = angleWrap(desired - state.heading);
    if (local.along > 190 && state.alt > r.alt + 24) {
      // Sailed over the strip too high: go around the circuit again.
      memory.stage = 'circuit';
      memory.leg = 0;
    }
    return {
      bank: clamp(err * 1.7, -1, 1),
      pitch: clamp((glideAlt - state.alt) * 0.055, -0.85, 0.75),
      throttleDelta: clamp((30 - state.speed) * 0.14, -1, 1),
    };
  }
  return { bank: 0, pitch: 0, throttleDelta: -1 };
}

export function flyAutopilot(level, maxSeconds = 360) {
  const state = createFlight(level);
  const memory = { stage: 'tow', until: 0, leg: 0 };
  const dt = 1 / 30;
  let bestAlignment = 0;
  for (let t = 0; t < maxSeconds; t += dt) {
    const input = autopilotInput(state, memory);
    stepFlight(state, input, dt);
    bestAlignment = Math.max(bestAlignment, state.alignment);
    if (state.phase === 'landed' || state.phase === 'crashed' || state.phase === 'field') break;
  }
  return { state, bestAlignment };
}
