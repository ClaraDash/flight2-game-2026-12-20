// Self-tests for Tow the Runway: pendulum swing, alignment scoring,
// release / re-tow, touchdown judging, fuel and stall, and the autopilot
// flying every valley end to end. Run: node tests/selftest.mjs

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS, levelWind, DEG } from '../game/src/levels.js';
import { terrainHeight, riverCenterX, valleyCenterX } from '../game/src/world.js';
import {
  createFlight, stepFlight, releaseRunway, retowRunway, scoreAlignment,
  towedRunwayPose, judgeTouchdown, finalScore, CABLE_LENGTH,
} from '../game/src/physics.js';
import { flyAutopilot } from '../game/src/autopilot.js';
import { makeShotState } from '../game/src/shots.js';
import { coachStep, coachChecklist, COACH_STEPS } from '../game/src/coach.js';
import { ACHIEVEMENTS, flightFacts, rankFor } from '../game/src/logbook.js';
import { predictSwing, settleCalm } from '../game/src/pendulum.js';
import { briefingFor } from '../game/src/briefing.js';

let passed = 0;
let failed = 0;
function check(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ok ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}
const near = (a, b, eps) => Math.abs(a - b) <= eps;

console.log('levels and world');
check('six valleys', LEVELS.length === 6);
check('every valley has wind, beacon and par',
  LEVELS.every((l) => l.windSpeed > 0 && l.beacon.alt > 150 && l.parTime > 100));
check('beacon sits in the valley, not inside a mountain',
  LEVELS.every((l) => terrainHeight(l, l.beacon.x, l.beacon.y) < l.beacon.alt - 90),
  LEVELS.map((l) => terrainHeight(l, l.beacon.x, l.beacon.y).toFixed(0)).join(','));
check('valley centreline bends toward the beacon',
  LEVELS.every((l) => near(valleyCenterX(l, l.beacon.y), l.beacon.x, 90)));
check('river stays near the valley floor',
  LEVELS.every((l) => Math.abs(riverCenterX(l, 1000) - valleyCenterX(l, 1000)) < 130));
check('wind blows from its stated heading',
  LEVELS.every((l) => {
    const w = levelWind(l);
    return near(Math.hypot(w.x, w.y), l.windSpeed, 0.01);
  }));

console.log('towed runway pendulum');
{
  const state = createFlight(LEVELS[0]);
  state.swing = 0;
  state.swingVel = 0;
  const headingBefore = state.heading;
  for (let i = 0; i < 90; i++) stepFlight(state, { bank: 1, pitch: 0, throttleDelta: 0 }, 1 / 30);
  check('banking right turns the tug right', state.heading > headingBefore + 0.2,
    `heading ${headingBefore} -> ${state.heading}`);
  check('the turn swings the towed strip wide', Math.abs(state.swing) > 0.12,
    `swing ${state.swing}`);
  const swingAfterTurn = state.swing;
  for (let i = 0; i < 240; i++) stepFlight(state, { bank: 0, pitch: 0, throttleDelta: 0 }, 1 / 30);
  check('pendulum settles when flying straight', Math.abs(state.swing) < Math.abs(swingAfterTurn),
    `swing ${swingAfterTurn} -> ${state.swing}`);
  const pose = towedRunwayPose(state);
  const cableDist = Math.hypot(pose.x - state.x, pose.y - state.y);
  check('strip trails one cable length behind', near(cableDist, CABLE_LENGTH, 1), `${cableDist}`);
}

console.log('alignment scoring');
{
  const level = LEVELS[0];
  const wind = levelWind(level);
  const perfect = createFlight(level);
  perfect.heading = wind.fromHeading;
  perfect.x = level.beacon.x + Math.sin(wind.fromHeading) * CABLE_LENGTH;
  perfect.y = level.beacon.y + Math.cos(wind.fromHeading) * CABLE_LENGTH;
  perfect.alt = level.beacon.alt + 21;
  perfect.swing = 0;
  perfect.swingVel = 0;
  const perfectScore = scoreAlignment(perfect, towedRunwayPose(perfect));
  check('strip on the beacon into the wind scores green', perfectScore.total > 88,
    `${perfectScore.total.toFixed(1)}`);
  const far = createFlight(level);
  const farScore = scoreAlignment(far, towedRunwayPose(far));
  check('strip far from the beacon scores low', farScore.total < 45, `${farScore.total.toFixed(1)}`);
  const crosswind = { ...perfect, swing: 0.9, swingVel: 0.4 };
  const crossScore = scoreAlignment(crosswind, towedRunwayPose(crosswind));
  check('swung-wide strip scores worse than a calm one', crossScore.total < perfectScore.total - 18,
    `${crossScore.total.toFixed(1)} vs ${perfectScore.total.toFixed(1)}`);
}

console.log('release, drift and re-tow');
{
  const level = LEVELS[0];
  const wind = levelWind(level);
  const state = createFlight(level);
  state.heading = wind.fromHeading;
  state.x = level.beacon.x + Math.sin(wind.fromHeading) * CABLE_LENGTH;
  state.y = level.beacon.y + Math.cos(wind.fromHeading) * CABLE_LENGTH;
  state.alt = level.beacon.alt + 21;
  state.swing = 0;
  state.swingVel = 0;
  state.runway = towedRunwayPose(state);
  check('release anchors the runway', releaseRunway(state) && state.phase === 'anchored');
  check('clean drop keeps its quality', state.anchorQuality > 88, `${state.anchorQuality}`);
  const anchoredX = state.runway.x;
  for (let i = 0; i < 60; i++) stepFlight(state, { bank: 0, pitch: 0, throttleDelta: 0 }, 1 / 30);
  check('clean anchor holds station', near(state.runway.x, anchoredX, 2));
  check('re-tow works when low over the strip', retowRunway(state) && state.phase === 'tow');
  releaseRunway(state);
  state.x += 1600;
  check('re-tow refuses from far away', retowRunway(state) === false && state.phase === 'anchored');

  const crooked = createFlight(level);
  crooked.runway = towedRunwayPose(crooked);
  releaseRunway(crooked);
  check('crooked drop records low quality', crooked.anchorQuality < 50, `${crooked.anchorQuality}`);
  const driftStart = { x: crooked.runway.x, y: crooked.runway.y };
  crooked.alt = level.beacon.alt + 160;
  for (let i = 0; i < 300; i++) stepFlight(crooked, { bank: 0, pitch: 0.4, throttleDelta: 0 }, 1 / 30);
  const drifted = Math.hypot(crooked.runway.x - driftStart.x, crooked.runway.y - driftStart.y);
  check('crooked anchor drifts downwind', drifted > 3, `${drifted.toFixed(1)} m`);
}

console.log('touchdown judging');
{
  const level = LEVELS[0];
  function judge({ sink, speed, headingOff, across }) {
    const state = createFlight(level);
    state.phase = 'anchored';
    state.runway = { x: 0, y: 0, alt: 220, heading: 0, anchored: true };
    state.heading = headingOff;
    state.speed = speed;
    state.climbRate = -sink;
    return judgeTouchdown(state, { along: -40, across });
  }
  check('gentle centred touchdown is good', judge({ sink: 2, speed: 30, headingOff: 0.03, across: 2 }).ok);
  check('slammed touchdown crashes', !judge({ sink: 12, speed: 30, headingOff: 0, across: 0 }).ok);
  check('fast touchdown crashes', !judge({ sink: 2, speed: 62, headingOff: 0, across: 0 }).ok);
  check('crossed-up touchdown crashes', !judge({ sink: 2, speed: 30, headingOff: 0.9, across: 0 }).ok);
  check('off-the-edge touchdown crashes', !judge({ sink: 2, speed: 30, headingOff: 0, across: 30 }).ok);
  check('downwind touchdown is allowed but noted',
    judge({ sink: 2, speed: 30, headingOff: Math.PI, across: 0 }).intoWind === false);
}

console.log('landing integration');
{
  const level = LEVELS[0];
  const state = createFlight(level);
  state.phase = 'anchored';
  state.runway = { x: level.beacon.x, y: level.beacon.y, alt: level.beacon.alt, heading: 0, anchored: true };
  state.anchorQuality = 85;
  state.x = level.beacon.x;
  state.y = level.beacon.y - 130;
  state.alt = level.beacon.alt + 9;
  state.heading = 0;
  state.speed = 30;
  state.throttle = 0.2;
  state.climbRate = -2.4;
  for (let i = 0; i < 900 && state.phase !== 'landed' && state.phase !== 'crashed'; i++) {
    stepFlight(state, { bank: 0, pitch: -0.24, throttleDelta: -1 }, 1 / 30);
  }
  check('final approach rolls out to a stop on the strip', state.phase === 'landed', state.phase);
  const score = finalScore(state);
  check('landed score earns stars', score.stars >= 2 && score.total > 900, JSON.stringify(score));
}

console.log('fuel, stall and terrain');
{
  const state = createFlight(LEVELS[0]);
  const idle = createFlight(LEVELS[0]);
  idle.throttle = 0.15;
  for (let i = 0; i < 300; i++) {
    stepFlight(state, { bank: 0, pitch: 0, throttleDelta: 1 }, 1 / 30);
    stepFlight(idle, { bank: 0, pitch: 0, throttleDelta: -1 }, 1 / 30);
  }
  check('full throttle burns fuel faster than idle',
    state.fuel < idle.fuel - 2.5, `full=${state.fuel.toFixed(1)} idle=${idle.fuel.toFixed(1)}`);
  const stalled = createFlight(LEVELS[0]);
  stalled.speed = 13;
  stalled.throttle = 0;
  stepFlight(stalled, { bank: 0, pitch: 1, throttleDelta: -1 }, 1 / 30);
  check('slow flight warns of the stall', stalled.warning.startsWith('STALL'), stalled.warning);
  const low = createFlight(LEVELS[0]);
  low.alt = terrainHeight(LEVELS[0], low.x, low.y) + 3;
  low.speed = 55;
  low.climbRate = -9;
  stepFlight(low, { bank: 0, pitch: -1, throttleDelta: 0 }, 1 / 10);
  check('hitting the valley floor while towing crashes', low.phase === 'crashed', low.phase);
}

console.log('autopilot flies every valley');
for (const level of LEVELS) {
  const { state } = flyAutopilot(level);
  const score = finalScore(state);
  check(`${level.name}: autopilot tows, drops and lands`,
    state.phase === 'landed' && state.anchorQuality >= 70,
    `${state.phase} anchor=${state.anchorQuality.toFixed(0)} t=${state.time.toFixed(0)} ${state.message}`);
  check(`${level.name}: score and time are sane`,
    score.stars >= 2 && state.time < level.parTime * 1.45,
    `stars=${score.stars} t=${state.time.toFixed(0)} par=${level.parTime}`);
}
{
  const a = flyAutopilot(LEVELS[0]).state;
  const b = flyAutopilot(LEVELS[0]).state;
  check('simulation is deterministic', a.x === b.x && a.y === b.y && a.time === b.time);
}

console.log('screenshot presets and offline game');
for (let shot = 1; shot <= 4; shot++) {
  const preset = makeShotState(shot);
  check(`shot ${shot} preset is a real game state`,
    Boolean(preset.state && preset.state.level && preset.state.runway !== undefined));
}
{
  // The cover shot is the drop moment: alignment green, strip swung
  // visibly wide, coach calling the release.
  const cover = makeShotState(1).state;
  check('cover shot alignment is in the green release zone',
    cover.alignment >= 78, `${cover.alignment.toFixed(1)}`);
  check('cover shot strip is swung wide on its cable',
    Math.abs(cover.swing) > 0.35, `${cover.swing}`);
  check('cover shot coach calls the drop', coachStep(cover).index === 2);
  const dusk = makeShotState(2).state;
  const duskDist = Math.hypot(dusk.x - dusk.runway.x, dusk.y - dusk.runway.y);
  check('dusk shot is on short final to the anchored strip',
    dusk.phase === 'anchored' && duskDist < 380, `${duskDist.toFixed(0)} m`);
  const night = makeShotState(3).state;
  check('night shot alignment is climbing toward green',
    night.alignment > 60, `${night.alignment.toFixed(1)}`);
}
{
  const here = dirname(fileURLToPath(import.meta.url));
  const gameDir = join(here, '..', 'game');
  const files = [];
  const walk = (dir, prefix = '') => {
    for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(dir, rel);
      else files.push(rel);
    }
  };
  walk(gameDir);
  const networkRefs = files.filter((rel) => {
    if (!/\.(html|js|css)$/.test(rel)) return false;
    const text = readFileSync(join(gameDir, rel), 'utf8');
    return /https?:\/\/|\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(text);
  });
  check('game files make no network requests', networkRefs.length === 0, networkRefs.join(','));
  check('game has a split source layout', files.filter((f) => f.endsWith('.js')).length >= 8,
    files.join(','));
}

console.log('tow coach and logbook');
{
  const s = createFlight(LEVELS[0]);
  s.alignment = 20;
  check('coach starts on swing', coachStep(s).index === 0);
  s.alignment = 60;
  s.alignmentParts = { position: 0.2, heading: 0.9, calm: 0.9, altitude: 0.9 };
  check('coach moves to align with weakest-part hint',
    coachStep(s).index === 1 && /ring/.test(coachStep(s).live));
  s.alignment = 85;
  check('coach calls the green drop', coachStep(s).index === 2);
  s.phase = 'anchored';
  s.runway = { x: s.x, y: s.y + 3000, heading: 0, anchored: true };
  s.anchorQuality = 88;
  check('coach sends pilot back after anchoring', coachStep(s).index === 3);
  const rail = coachChecklist(s);
  check('coach rail marks done/current/upcoming',
    rail.length === COACH_STEPS.length
    && rail[0].status === 'done' && rail[3].status === 'current');
}
{
  const s = createFlight(LEVELS[3]); // Lantern Night
  s.phase = 'landed';
  s.releases = 1;
  s.anchorQuality = 93;
  s.touchdown = { sink: 1.2, centered: 0.9 };
  s.fuel = 40;
  const facts = flightFacts(s, { stars: 3, total: 2200 }, { alignment: 86, calm: 0.95 });
  const earned = ACHIEVEMENTS.filter((b) => b.test(facts)).map((b) => b.id);
  check('logbook facts earn mechanism badges',
    ['first-drop', 'green-drop', 'bullseye-anchor', 'calm-pendulum',
      'butter-landing', 'dead-centre', 'night-owl', 'three-star-tug']
      .every((id) => earned.includes(id)), earned.join(','));
  check('logbook has twelve badges', ACHIEVEMENTS.length === 12);
  check('rank climbs with badges',
    rankFor({ earned: {} }).title === 'Cable Cadet'
    && rankFor({ earned: Object.fromEntries(ACHIEVEMENTS.map((b) => [b.id, 1])) }).title
      === 'Legend of the Cable');
}
{
  const settled = predictSwing(0.5, 0);
  check('pendulum prediction decays toward centre',
    Math.abs(settled.angle) < 0.5 && Math.abs(settled.vel) < 1.2,
    JSON.stringify(settled));
  check('calm strip settles calm, wild strip does not',
    settleCalm(0.02, 0.01) > 0.9 && settleCalm(0.8, 1.4) < 0.45);
  const dawn = briefingFor(LEVELS[0]);
  const storm = briefingFor(LEVELS[5]);
  check('briefing rates storm harder than dawn',
    storm.difficulty > dawn.difficulty
    && dawn.anchorHeadingDeg === LEVELS[0].windFromDeg
    && /runway arrives/.test('the runway arrives with you'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
