// Frozen preset states for the four screenshots (?shot=1..4). Each is a
// real moment of the game — the strip swung wide and green over a dawn
// valley, final approach to the anchored runway at dusk, night towing
// by the edge lights, and the landed score screen — rendered by the
// same code the player flies.

import { LEVELS, levelWind } from './levels.js';
import { createFlight, towedRunwayPose, scoreAlignment } from './physics.js';

// Fly toward the beacon with the strip swung wide on its cable, its
// heading already walked into the wind: the cover shot is the drop
// moment itself, alignment green, ring ahead, strip out to one side.
function approachingBeacon(level, distance, side, swing, altOff = 26, swingVel = 0.05) {
  const state = createFlight(level);
  const wind = levelWind(level);
  const h = wind.fromHeading;
  state.swing = swing;
  state.swingVel = (swing > 0 ? 1 : -1) * swingVel;
  // Heading chosen so the towed strip itself points into the wind.
  state.heading = h - swing * 0.78 - state.swingVel * 0.4;
  state.x = level.beacon.x - Math.sin(h) * distance + Math.cos(h) * side;
  state.y = level.beacon.y - Math.cos(h) * distance - Math.sin(h) * side;
  state.alt = level.beacon.alt + altOff;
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
    // Offset to the right of final so the anchored strip sits big and
    // clear ahead-left of the tug, sequencer lights racing at it.
    state.x = state.runway.x - f.x * 275 + r.x * 128;
    state.y = state.runway.y - f.y * 275 + r.y * 128;
    state.alt = state.runway.alt + 38;
    state.heading = wind.fromHeading - 0.22;
    state.bank = -0.09;
    state.speed = 31;
    state.throttle = 0.34;
    state.climbRate = -2.6;
    state.fuel = 71;
    state.time = 132;
    state.camHeading = state.heading;
    return { levelIndex: 2, state, screen: 'playing', renderTime: 132.4 };
  }
  if (shot === 3) {
    const level = LEVELS[3]; // Lantern Night, strip swung wide left
    const state = approachingBeacon(level, 520, -40, 0.46, 30);
    state.bank = 0.34;
    state.speed = 41;
    state.throttle = 0.66;
    state.climbRate = 0.8;
    state.fuel = 82;
    state.time = 47;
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
  // Shot 1, the cover: Dawn Meadow at the drop moment — strip swung
  // wide right on its cable, alignment green, DROP ZONE ring and the
  // ghost runway ahead, coach calling the release.
  const level = LEVELS[0];
  const state = approachingBeacon(level, 285, 20, -0.42, 22, 0.02);
  state.bank = -0.34;
  state.speed = 39;
  state.throttle = 0.62;
  state.climbRate = 1.4;
  state.fuel = 88;
  state.time = 24;
  return { levelIndex: 0, state, screen: 'playing', renderTime: 24.6 };
}

export function shotFromQuery(search) {
  const match = /[?&]shot=([1-4])\b/.exec(search || '');
  return match ? Number(match[1]) : 0;
}
