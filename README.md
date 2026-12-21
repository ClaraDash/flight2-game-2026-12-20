# flight2-game-2026-12-20

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/ClaraDash/flight2-game-2026-12-20/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/ClaraDash/flight2-game-2026-12-20/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

# Tow the Runway （拖着跑道飞）

**Your runway is on a tow cable behind you: swing it into the wind, drop it, then land on the runway you towed.**

![Tow the Runway — chase view at the drop moment: the lit strip swung wide on its pennant cable, alignment green at 78%, DROP ZONE ring and ghost runway ahead over a dawn valley, slim lit instruments](screenshots/1-tow-the-runway.jpg)

Six valleys have no airfields, so your tug plane tows a floating runway
strip on a 150 m cable. The strip swings behind you like a pendulum:
every bank throws it wide, gusts shove it, and a lazy turn lets it
oscillate through the drop. Fly over the gold DROP ZONE ring so the
strip trails onto it, nose into the wind, watch the alignment meter
turn green, press Space to anchor the runway — then turn back, line up
on your own strip, and land on it. A crooked drop drifts downwind;
fly low over it and press T to pick the cable up and tow again.

## The sortie

1. **Tow** — a big chase view over a living procedural valley: sunlit
   river, pine ridges, field patches, a valley road, villages that
   have never seen a runway, and the gold DROP ZONE ring ahead.
2. **Swing** — A/D bank is what swings the strip; the alignment meter
   scores position, into-wind heading, calm swing and drop altitude.
3. **Drop** — Space anchors the strip on its balloons. Quality is
   remembered: a clean anchor holds station, a crooked one drifts.
4. **Land** — turn back and touch down near 110 km/h with a gentle
   sink, judged on gentleness, centreline, speed and heading. Roll
   out to a stop for up to three stars per valley (18 in all).

Valleys: Dawn Meadow, River Bend, Ember Dusk, Lantern Night (fly by
the edge lights), Sawtooth Canyon, Storm Gate (rain, lightning, gusts
that make the runway want to fly). Fuel burns faster at full throttle
and the tug stalls near 61 km/h, so a sortie is a series of decisions,
not a cruise. Lit instruments throughout, kept slim so the valley
owns the frame: altitude, airspeed and heading readouts, vertical
speed, fuel, a pocket tow radar and round gauges around the meter.
Synthesized WebAudio — engine, wind, release clunk, anchor chime,
touchdown thud, stall beeper. Title, valley select, help, pause, win
and crash screens with advice for the next tow. An autopilot demo (G)
flies the whole manoeuvre hands-off.

## Learning the tow

The mechanism is unusual, so the game teaches it while you fly:

- **Tow coach** — one job at a time, in flight order: swing the strip,
  line it up into the wind, drop it green, turn back, land on it. The
  card reads live state and names the weakest alignment part, so the
  next correction is always explicit.
- **Pendulum gauge** — the strip's swing trail on an arc, a ghost bar
  predicting where the swing settles, and a green calm band. Drop
  while the ghost sits in the band and the strip anchors calm instead
  of slewing sideways. Cable tension tints gold in a hard bank.
- **Living sky** — bird flocks on the thermals, balloons drifting with
  the same wind you fight, a rival tug towing its own lit strip,
  windsocks streaming at the beacon, chimney smoke leaning downwind,
  fireflies over Lantern Night. Scenery that reads the wind for you.
- **Pre-flight briefing** — each valley carded before takeoff: wind
  and anchor heading, beacon height, par and fuel, gust character and
  a tow-difficulty rating. There is no airfield below; the runway
  arrives with you.
- **Logbook** — every landing writes a page. Twelve badges reward the
  skills the tow teaches (green drop, bullseye anchor, calm pendulum,
  second-chance re-tow, butter landing, night and storm landings),
  and your rank climbs from Cable Cadet to Legend of the Cable.

## Controls

- **A / D** or **← / →** — bank (this swings the towed runway)
- **W / S** or **↑ / ↓** — pitch
- **Shift** — throttle up · **C** — throttle down / brake
- **Space / F** — drop (anchor) the runway · **T** — re-tow it
- **P** pause · **R** restart · **M** mute · **G** autopilot demo · **H** help
- **Mouse** — drag to steer, click buttons (including DROP RUNWAY)

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

The game is `game/` as plain static files — no build step, no network
request, keyboard and mouse in a desktop browser. `main.ts` (Node 22)
hands the entry in: it preflights the files, copies `game/` and
`screenshots/` to `/output` (`MAKEFUN_OUTPUT_DIR` outside the grader)
and writes `dossier.json` with the vendored kit library.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
node tests/selftest.mjs   # 66 checks; the autopilot lands all 6 valleys
```

## Layout

- `game/src/physics.js` — tug flight model, runway pendulum, alignment
  scoring, anchor drift, touchdown judging
- `game/src/autopilot.js` — tows, drops, flies the circuit, lands
- `game/src/render.js` — chase-camera pseudo-3D valley, aircraft, strip
- `game/src/hud.js` — compass tape, lit gauges, alignment meter, radar
- `game/src/levels.js` / `world.js` — six valleys, procedural terrain
- `game/src/app.js` — shell, input, screens · `sound.js` — WebAudio
- `game/src/coach.js` — tow coach: five jobs, live weakest-part hints
- `game/src/pendulum.js` — swing trail, settle ghost, calm band
- `game/src/sky-life.js` — birds, balloons, rival tug, windsocks
- `game/src/briefing.js` — pre-flight valley briefing cards
- `game/src/logbook.js` — twelve badges, career pages, tug rank
- `screenshots/` — four real renders (`?shot=1..4` frozen presets)

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
