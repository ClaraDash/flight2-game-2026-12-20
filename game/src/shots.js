// Frozen preset states for the four screenshots (?shot=1..4). Each is a
// real moment of the game — towing the strip wide over a dawn valley,
// final approach to the anchored runway at dusk, night towing by the
// edge lights, and the landed score screen — rendered by the same code.

import { LEVELS, levelWind } from './levels.js';
import { createFlight, towedRunwayPose, scoreAlignment } from './physics.js';

function approachingBeacon(level, distance, side, swing) {
  const state = createFlight(level);
  const wind = levelWind(level);
  const h = wind.fromHeading;
  state.heading = h - swing * 0.3;
  state.x = level.beacon.x - Math.sin(h) * distance + Math.cos(h) * side;
  state.y = level.beacon.y - Math.cos(h) * distance - Math.sin(h) * side;
  state.alt = level.beacon.alt + 40;
  state.swing = swing;
  state.swingVel = swing > 0 ? 0.07 : -0.07;
  state.runway = towedRunwayPose(state);
  const scored = scoreAlignment(state, state.runway);
  state.alignment = scored.total;
  state.alignmentParts = scored;
  state.camHeading = state.heading;
  return state;
}

export function makeShotState(shot) {
  if (shot === 2) {
    const level = LEVELS[2]; // Ember Dusk, on final to the anchored strip
    const state = createFlight(level);
    const wind = levelWind(level);
    state.phase = 'anchored';
    state.runway = {
      x: level.beacon.x, y: level.beacon.y, alt: level.beacon.alt,
      heading: wind.fromHeading, anchored: true,
    };
    state.anchorQuality = 88;
    state.alignment = 88;
    const f = { x: Math.sin(wind.fromHeading), y: Math.cos(wind.fromHeading) };
    const r = { x: Math.cos(wind.fromHeading), y: -Math.sin(wind.fromHeading) };
    state.x = state.runway.x - f.x * 340 + r.x * 34;
    state.y = state.runway.y - f.y * 340 + r.y * 34;
    state.alt = state.runway.alt + 54;
    state.heading = wind.fromHeading - 0.035;
    state.bank = 0.07;
    state.speed = 31;
    state.throttle = 0.34;
    state.climbRate = -2.6;
    state.fuel = 71;
    state.time = 132;
    state.message = 'RUNWAY ANCHORED — LAND ON THE STRIP YOU TOWED';
    state.messageTime = 5;
    state.camHeading = state.heading;
    return { levelIndex: 2, state, screen: 'playing', renderTime: 132.4 };
  }
  if (shot === 3) {
    const level = LEVELS[3]; // Lantern Night, strip swung wide right
    const state = approachingBeacon(level, 560, -130, 0.52);
    state.bank = 0.37;
    state.speed = 41;
    state.throttle = 0.66;
    state.fuel = 82;
    state.time = 47;
    state.message = 'EDGE LIGHTS LIT — SWING IT INTO THE WIND';
    state.messageTime = 5;
    return { levelIndex: 3, state, screen: 'playing', renderTime: 47.3 };
  }
  if (shot === 4) {
    const level = LEVELS[0]; // Landed: the score screen over the strip
    const state = createFlight(level);
    const wind = levelWind(level);
    state.phase = 'landed';
    state.runway = {
      x: level.beacon.x, y: level.beacon.y, alt: level.beacon.alt,
      heading: wind.fromHeading, anchored: true,
    };
    state.anchorQuality = 91;
    state.alignment = 91;
    state.touchdown = {
      ok: true, quality: 93, sink: 1.8, headErr: 0.05, intoWind: true,
      gentle: 0.78, centered: 0.92, reasons: [],
    };
    const f = { x: Math.sin(wind.fromHeading), y: Math.cos(wind.fromHeading) };
    state.x = state.runway.x + f.x * 36;
    state.y = state.runway.y + f.y * 36;
    state.alt = state.runway.alt + 1.2;
    state.heading = wind.fromHeading;
    state.speed = 0;
    state.throttle = 0.08;
    state.fuel = 46;
    state.time = 128;
    state.camHeading = state.heading;
    return { levelIndex: 0, state, screen: 'win', renderTime: 128.2 };
  }
  // Shot 1, the cover: Dawn Meadow, strip swung wide on its cable,
  // beacon ring ahead, alignment meter climbing.
  const level = LEVELS[0];
  const state = approachingBeacon(level, 440, 46, -0.47);
  state.bank = -0.35;
  state.speed = 39;
  state.throttle = 0.62;
  state.climbRate = 1.4;
  state.fuel = 88;
  state.time = 24;
  state.message = 'THE STRIP FOLLOWS YOUR TURN — SWING IT INTO THE WIND';
  state.messageTime = 5;
  return { levelIndex: 0, state, screen: 'playing', renderTime: 24.6 };
}

export function shotFromQuery(search) {
  const match = /[?&]shot=([1-4])\b/.exec(search || '');
  return match ? Number(match[1]) : 0;
}

