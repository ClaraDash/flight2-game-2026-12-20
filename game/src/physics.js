// Flight model for Tow the Runway: a powered tug plane, a runway strip on
// a tow cable swinging behind it like a pendulum, anchor-and-land judging.
// Pure simulation with no DOM, so node self-tests fly the same code.

import { clamp, angleWrap, headingVector, rightVector } from './rng.js';
import { DEG, levelWind } from './levels.js';
import { terrainHeight } from './world.js';

export const CABLE_LENGTH = 150;
export const RUNWAY_LENGTH = 330;
export const RUNWAY_WIDTH = 38;
export const STALL_SPEED = 17;

export function createFlight(level) {
  return {
    level,
    phase: 'tow', // tow -> anchored -> rollout -> landed | crashed | field
    time: 0,
    x: 0, y: -350,
    alt: level.startAlt,
    heading: level.startHeadingDeg * DEG,
    speed: 38,
    throttle: 0.55,
    bank: 0,
    climbRate: 0,
    fuel: level.fuel,
    hull: 100,
    swing: 0.34,        // runway pendulum angle behind the tail, radians
    swingVel: 0,
    runway: null,       // filled every step: where the strip is right now
    anchorQuality: 0,
    alignment: 0,
    alignmentParts: { position: 0, heading: 0, calm: 0, altitude: 0 },
    touchdown: null,
    message: '',
    messageTime: 0,
    warning: '',
    gust: 0,
    retows: 0,
    releases: 0,
  };
}

export function towedRunwayPose(state) {
  const dirAngle = state.heading + Math.PI + state.swing;
  const cx = state.x + Math.sin(dirAngle) * CABLE_LENGTH;
  const cy = state.y + Math.cos(dirAngle) * CABLE_LENGTH;
  const heading = state.heading + state.swing * 0.78 + state.swingVel * 0.4;
  const alt = state.alt - 16 - Math.cos(state.swing) * 5
    + Math.sin(state.time * 1.7) * 1.2;
  return { x: cx, y: cy, alt, heading, anchored: false };
}

export function scoreAlignment(state, pose) {
  const level = state.level;
  const wind = levelWind(level);
  const dx = pose.x - level.beacon.x;
  const dy = pose.y - level.beacon.y;
  const dist = Math.hypot(dx, dy);
  const headErr = Math.abs(angleWrap(pose.heading - wind.fromHeading));
  const position = clamp(1 - dist / 900, 0, 1);
  const heading = clamp(1 - headErr / 0.95, 0, 1);
  const calm = clamp(1 - Math.abs(state.swingVel) / 0.55, 0, 1);
  const altitude = clamp(1 - Math.abs(pose.alt - level.beacon.alt) / 130, 0, 1);
  const total = 100 * (0.44 * position + 0.34 * heading + 0.1 * calm + 0.12 * altitude);
  return { total, position, heading, calm, altitude, dist, headErr };
}

export function releaseRunway(state) {
  if (state.phase !== 'tow') return false;
  const pose = towedRunwayPose(state);
  const scored = scoreAlignment(state, pose);
  state.runway = { ...pose, anchored: true, driftX: 0, driftY: 0 };
  state.anchorQuality = scored.total;
  state.phase = 'anchored';
  state.releases++;
  state.message = scored.total >= 70
    ? 'RUNWAY ANCHORED — BEAUTIFUL DROP. TURN BACK AND LAND'
    : scored.total >= 45
      ? 'RUNWAY ANCHORED — WORKABLE. TURN BACK AND LAND'
      : 'RUNWAY ANCHORED CROOKED — IT WILL DRIFT. LAND CAREFULLY OR RE-TOW (T)';
  state.messageTime = 5;
  return true;
}

export function retowRunway(state) {
  if (state.phase !== 'anchored' || !state.runway) return false;
  const dist = Math.hypot(state.x - state.runway.x, state.y - state.runway.y);
  if (dist > 330 || Math.abs(state.alt - state.runway.alt) > 130) {
    state.message = 'TOO FAR TO PICK THE CABLE UP — FLY LOW OVER THE STRIP, THEN T';
    state.messageTime = 3.5;
    return false;
  }
  state.phase = 'tow';
  state.swing = 0.15;
  state.swingVel = 0;
  state.retows++;
  state.message = 'CABLE PICKED UP — TOWING AGAIN. SWING IT INTO THE WIND';
  state.messageTime = 4;
  return true;
}

export function judgeTouchdown(state, local) {
  const sink = -state.climbRate;
  const headErr = Math.min(
    Math.abs(angleWrap(state.heading - state.runway.heading)),
    Math.abs(angleWrap(state.heading - state.runway.heading - Math.PI)),
  );
  const intoWind = Math.abs(angleWrap(state.heading - state.runway.heading)) < Math.PI / 2;
  const reasons = [];
  if (sink > 9.5) reasons.push('slammed in');
  if (state.speed > 54) reasons.push('far too fast');
  if (headErr > 0.62) reasons.push('crossed up with the strip');
  if (Math.abs(local.across) > RUNWAY_WIDTH / 2) reasons.push('off the edge');
  const gentle = clamp(1 - sink / 8, 0, 1);
  const centered = clamp(1 - Math.abs(local.across) / (RUNWAY_WIDTH / 2), 0, 1);
  const speedScore = clamp(1 - Math.abs(state.speed - 30) / 26, 0, 1);
  const headingScore = clamp(1 - headErr / 0.62, 0, 1);
  return {
    ok: reasons.length === 0,
    reasons, sink, headErr, intoWind,
    quality: 100 * (0.34 * gentle + 0.26 * centered + 0.2 * speedScore + 0.2 * headingScore),
    gentle, centered,
  };
}

export function runwayLocal(state, x, y) {
  const r = state.runway;
  const f = headingVector(r.heading);
  const right = rightVector(r.heading);
  const dx = x - r.x;
  const dy = y - r.y;
  return { along: dx * f.x + dy * f.y, across: dx * right.x + dy * right.y };
}

export function finalScore(state) {
  const level = state.level;
  const anchor = state.anchorQuality;
  const landing = state.touchdown ? state.touchdown.quality : 0;
  const timeBonus = clamp(1 - state.time / (level.parTime * 1.9), 0, 1) * 100;
  const fuelBonus = clamp(state.fuel, 0, 100);
  const total = Math.round(anchor * 9 + landing * 11 + timeBonus * 4 + fuelBonus * 3
    - state.retows * 120);
  let stars = 0;
  if (state.phase === 'landed') {
    stars = 1;
    if (anchor >= 58 && landing >= 55) stars = 2;
    if (anchor >= 76 && landing >= 74 && state.time <= level.parTime * 1.25) stars = 3;
  }
  return { anchor, landing, timeBonus, fuelBonus, total: Math.max(0, total), stars };
}

// input: {bank:-1..1, pitch:-1..1, throttleDelta:-1..1}
export function stepFlight(state, input, dt) {
  if (state.phase === 'landed' || state.phase === 'crashed' || state.phase === 'field') return state;
  const level = state.level;
  const wind = levelWind(level);
  state.time += dt;
  if (state.messageTime > 0) state.messageTime -= dt;

  // Gusts: storm valleys shove the pendulum around.
  const gustAmp = level.windSpeed >= 10 ? 1 : level.windSpeed >= 7 ? 0.45 : 0.12;
  state.gust = Math.sin(state.time * 0.9 + level.seed) * gustAmp
    + Math.sin(state.time * 2.3) * gustAmp * 0.5;

  if (state.phase === 'rollout') {
    const f = headingVector(state.heading);
    state.speed = Math.max(0, state.speed - 7.5 * dt);
    state.x += f.x * state.speed * dt;
    state.y += f.y * state.speed * dt;
    state.alt = state.runway.alt + 1.2;
    state.climbRate = 0;
    state.bank *= 1 - 3 * dt;
    if (state.speed < 6) {
      state.phase = 'landed';
      state.message = 'DOWN AND STOPPED ON THE RUNWAY YOU TOWED';
    }
    return state;
  }

  // Throttle and fuel: boost is a decision, not a default.
  state.throttle = clamp(state.throttle + (input.throttleDelta || 0) * 0.55 * dt, 0, 1);
  if (state.fuel > 0) {
    state.fuel = Math.max(0, state.fuel - (0.16 + state.throttle * 0.42) * dt);
  } else {
    state.throttle = Math.max(0, state.throttle - 0.8 * dt);
  }

  // Bank, turn, pitch. Controls answer at every speed, less when stalled.
  const authority = clamp(state.speed / 30, 0.35, 1);
  const bankTarget = clamp(input.bank || 0, -1, 1) * 0.68 * authority;
  state.bank += (bankTarget - state.bank) * Math.min(1, 3.2 * dt);
  const turnRate = (9.81 * Math.tan(state.bank) / Math.max(state.speed, 16)) * 1.18;
  state.heading = angleWrap(state.heading + turnRate * dt);

  const stalled = state.speed < STALL_SPEED;
  let climbTarget = clamp(input.pitch || 0, -1, 1) * 10.5;
  if (stalled) climbTarget = -7.5;
  state.climbRate += (climbTarget - state.climbRate) * Math.min(1, 2.1 * dt);
  state.alt += state.climbRate * dt;

  const speedTarget = 15 + state.throttle * 47;
  state.speed += (speedTarget - state.speed) * 0.32 * dt - state.climbRate * 0.16 * dt;
  state.speed = clamp(state.speed, 9, 68);

  const f = headingVector(state.heading);
  state.x += (f.x * state.speed + wind.x * 0.5 + state.gust * 1.6) * dt;
  state.y += (f.y * state.speed + wind.y * 0.5) * dt;

  // The towed runway pendulum: turning swings it wide, wind pushes it,
  // and a lazy pilot lets it oscillate through the drop.
  if (state.phase === 'tow') {
    const windAcross = wind.x * Math.cos(state.heading) - wind.y * Math.sin(state.heading);
    const accel = -0.62 * Math.sin(state.swing)
      - 0.34 * state.swingVel
      - turnRate * 1.55
      + windAcross * 0.006
      + state.gust * 0.05;
    state.swingVel += accel * dt;
    state.swing = clamp(state.swing + state.swingVel * dt, -1.25, 1.25);
    state.runway = towedRunwayPose(state);
    const scored = scoreAlignment(state, state.runway);
    state.alignment = scored.total;
    state.alignmentParts = scored;
  } else if (state.phase === 'anchored' && state.runway) {
    // A crooked anchor drifts downwind; a clean one holds station.
    const drift = clamp(1 - state.anchorQuality / 72, 0, 1);
    state.runway.x += wind.x * 0.34 * drift * dt;
    state.runway.y += wind.y * 0.34 * drift * dt;
    state.alignment = state.anchorQuality;
  }

  // Warnings the pilot can act on.
  state.warning = '';
  if (stalled) state.warning = 'STALL — NOSE DOWN, ADD THROTTLE';
  else if (state.fuel <= 0) state.warning = 'FUEL EMPTY — GLIDE TO YOUR RUNWAY';
  else if (state.fuel < 18) state.warning = 'LOW FUEL';
  else if (state.speed > 58) state.warning = 'OVERSPEED — THROTTLE BACK (C)';
  else if (state.phase === 'tow' && state.alignment >= 78) state.warning = 'ALIGNED — RELEASE THE RUNWAY (SPACE)';

  // Touchdown, terrain, and the edges of the world.
  const ground = terrainHeight(level, state.x, state.y);
  if (state.phase === 'anchored' && state.runway) {
    const local = runwayLocal(state, state.x, state.y);
    const onStrip = Math.abs(local.along) < RUNWAY_LENGTH / 2 + 6
      && Math.abs(local.across) < RUNWAY_WIDTH / 2 + 4;
    if (onStrip && state.alt <= state.runway.alt + 2.2 && state.climbRate < 2.5) {
      const judged = judgeTouchdown(state, local);
      state.touchdown = judged;
      if (judged.ok) {
        state.phase = 'rollout';
        state.alt = state.runway.alt + 1.2;
        if (judged.sink > 5.5) state.hull -= 18;
        state.message = judged.intoWind
          ? 'TOUCHDOWN INTO THE WIND — ROLL IT OUT'
          : 'TOUCHDOWN DOWNWIND — BRAKE WITH C';
        state.messageTime = 4;
      } else {
        state.phase = 'crashed';
        state.hull = Math.max(0, state.hull - 70);
        state.message = 'CRASHED ON YOUR OWN RUNWAY: ' + judged.reasons.join(', ').toUpperCase();
      }
      return state;
    }
    if (onStrip && state.alt < state.runway.alt - 7 && state.alt > state.runway.alt - 26) {
      state.phase = 'crashed';
      state.message = 'CLIPPED THE UNDERSIDE OF YOUR OWN RUNWAY';
      return state;
    }
  }
  if (state.alt <= ground + 2) {
    const gentle = -state.climbRate < 4.5 && state.speed < 36 && Math.abs(state.bank) < 0.3;
    if (gentle && state.phase === 'anchored') {
      state.phase = 'field';
      state.message = 'YOU LANDED IN THE VALLEY — BUT NOT ON THE RUNWAY YOU TOWED';
    } else {
      const wasTowing = state.phase === 'tow';
      state.phase = 'crashed';
      state.hull = 0;
      state.message = wasTowing
        ? 'THE VALLEY FLOOR ARRIVED BEFORE THE RUNWAY DID'
        : 'CRASHED INTO THE TERRAIN';
    }
    state.alt = ground + 2;
    return state;
  }
  state.alt = Math.min(state.alt, 900);
  return state;
}
