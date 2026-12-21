// Tow the Runway — make.fun best-flight-game-20261220-1200 entry (Node 22,
// standard library only).
//
// Your runway is on a tow cable behind you: swing it into the wind, drop
// it at the beacon, turn back, and land on the runway you towed. Six
// valleys (dawn, river, dusk, night, canyon, storm), a chase camera over
// procedural terrain, a pendulum-swinging floating strip, alignment
// scoring, anchor drift, re-towing, fuel and stall discipline, lit
// instruments (altitude, airspeed, heading, vertical speed), synthesized
// sound, and a complete shell: title, valley select, help, pause, win
// and crash screens. The chase view is built to be read at a glance:
// a large tug with wingtip vortices, the lit strip swung wide on a
// pennant cable with tension glow, the gold DROP ZONE ring and ghost
// runway ahead, and a slim HUD (one mechanism line, left-column coach,
// thin instrument bar) over a dense procedural valley. A tow coach narrates the five jobs (swing, align,
// drop, return, land), a pendulum gauge predicts where the strip
// settles, a living sky (birds, balloons, a rival tug, windsocks)
// reads the wind for you, a pre-flight briefing cards each valley, and
// a logbook keeps twelve mechanism badges and your tug rank.
//
// The game is game/ as plain static files (no build step, no network).
// This program preflights the entry, copies game/ and screenshots/ to
// /output (MAKEFUN_OUTPUT_DIR outside the grader) and writes
// dossier.json with buildDossier from the vendored kit library, exactly
// as the gate rebuilds it.
//
// Play locally:  node serve.ts   then open http://localhost:8080
// Hand in:       mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const ENTRY = {
  title: 'Tow the Runway',
  mechanism: 'Your runway is on a tow cable behind you: swing it into the wind, drop it, then land on the runway you towed.',
  valleys: ['Dawn Meadow', 'River Bend', 'Ember Dusk', 'Lantern Night', 'Sawtooth Canyon', 'Storm Gate'],
  controls: 'A/D bank (swings the strip), W/S pitch, Shift/C throttle, Space drop, T re-tow, P pause, M mute, G autopilot demo, mouse drag + buttons',
};

function listFiles(dir: string, prefix = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...listFiles(dir, rel));
    else if (entry.isFile()) found.push(rel);
  }
  return found;
}

/** Fail loudly before copying if the entry would break the gate. */
function preflight(): void {
  const problems: string[] = [];
  const gameDir = join(here, 'game');
  if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing');
  if (!existsSync(join(here, 'vendor', 'makefun-game.ts'))) problems.push('vendor/makefun-game.ts is missing');
  if (!existsSync(join(here, 'LICENSE'))) problems.push('LICENSE is missing');

  const gameFiles = existsSync(gameDir) ? listFiles(gameDir) : [];
  let gameBytes = 0;
  for (const rel of gameFiles) {
    const path = join(gameDir, rel);
    gameBytes += statSync(path).size;
    if (/\.(html|js|mjs|css)$/.test(rel)) {
      const text = readFileSync(path, 'utf8');
      if (/https?:\/\//.test(text) || /src=["']\/\//.test(text)) {
        problems.push(`game/${rel} references the network; the game must play offline`);
      }
      if (/\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(text)) {
        problems.push(`game/${rel} makes a network call; the game must play offline`);
      }
    }
  }
  if (gameFiles.length > 993) problems.push(`game/ holds ${gameFiles.length} files (max 993)`);
  if (gameBytes > 48 * 1024 * 1024) problems.push(`game/ is ${gameBytes} bytes (max 48 MiB)`);

  const shotsDir = join(here, 'screenshots');
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort()
    : [];
  if (shots.length < 3 || shots.length > 4) {
    problems.push(`screenshots/ holds ${shots.length} images (need 3 or 4)`);
  }
  for (const name of shots) {
    const bytes = statSync(join(shotsDir, name)).size;
    if (bytes > 256 * 1024) problems.push(`screenshots/${name} is ${bytes} bytes (max 256 KiB)`);
    if (!/\.(png|jpe?g)$/i.test(name)) problems.push(`screenshots/${name} is not a PNG or JPEG`);
  }

  if (problems.length > 0) {
    console.error('Tow the Runway preflight failed:');
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`${ENTRY.title}: ${ENTRY.mechanism}`);
  console.log(`Valleys: ${ENTRY.valleys.join(' · ')}`);
  console.log(`Controls: ${ENTRY.controls}`);
  console.log(`Preflight ok: ${gameFiles.length} game files (${gameBytes} bytes), ${shots.length} screenshots (${shots.join(', ')}).`);
}

preflight();

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps: only text_max_bytes shapes the dossier bytes; the
// others refuse an entry the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Wrote ${join(out, 'dossier.json')} (${Buffer.byteLength(dossier)} bytes) with game/ and screenshots/.`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
