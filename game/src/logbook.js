// Flight logbook for Tow the Runway.
//
// Every landing writes a page: where you dropped the strip, how well it
// anchored, how gently you put the plane on it, and which badges the
// flight earned. Twelve achievements reward the skills the mechanism
// actually teaches — swinging the strip calm, dropping it green, picking
// the cable back up after a bad drop, landing at night, in a storm, on
// fumes — rather than raw repetition.
//
// Storage is best-effort localStorage with an in-memory fallback, so the
// game still runs from a file:// preview or a locked-down iframe.

const STORAGE_KEY = 'tow-the-runway-logbook-v1';

export const ACHIEVEMENTS = [
  {
    id: 'first-drop',
    name: 'First Drop',
    detail: 'Anchor a towed runway for the first time.',
    test: (f) => f.releases >= 1,
  },
  {
    id: 'green-drop',
    name: 'Green Drop',
    detail: 'Release the strip at 78% alignment or better.',
    test: (f) => f.bestAlignment >= 78,
  },
  {
    id: 'bullseye-anchor',
    name: 'Bullseye Anchor',
    detail: 'Anchor the strip at 90% quality or better.',
    test: (f) => f.anchorQuality >= 90,
  },
  {
    id: 'calm-pendulum',
    name: 'Calm Pendulum',
    detail: 'Drop with the strip barely swinging.',
    test: (f) => f.calmAtDrop >= 0.9,
  },
  {
    id: 'second-chance',
    name: 'Second Chance',
    detail: 'Pick the cable back up after a bad drop, then land.',
    test: (f) => f.retows >= 1 && f.landed,
  },
  {
    id: 'butter-landing',
    name: 'Butter Landing',
    detail: 'Touch down so gently the strip barely notices.',
    test: (f) => f.landed && f.touchdownSink <= 1.6,
  },
  {
    id: 'dead-centre',
    name: 'Dead Centre',
    detail: 'Land within a wingspan of the centreline.',
    test: (f) => f.landed && f.centreOffset <= 6,
  },
  {
    id: 'night-owl',
    name: 'Night Owl',
    detail: 'Land on your strip in Lantern Night.',
    test: (f) => f.landed && f.levelId === 'lantern-night',
  },
  {
    id: 'storm-rider',
    name: 'Storm Rider',
    detail: 'Land on your strip at Storm Gate.',
    test: (f) => f.landed && f.levelId === 'storm-gate',
  },
  {
    id: 'canyon-runner',
    name: 'Canyon Runner',
    detail: 'Land on your strip in Sawtooth Canyon.',
    test: (f) => f.landed && f.levelId === 'sawtooth-canyon',
  },
  {
    id: 'on-fumes',
    name: 'On Fumes',
    detail: 'Land with the fuel gauge kissing empty.',
    test: (f) => f.landed && f.fuelLeft <= 12,
  },
  {
    id: 'three-star-tug',
    name: 'Three-Star Tug',
    detail: 'Earn three stars in a single valley.',
    test: (f) => f.stars >= 3,
  },
];

const RANKS = [
  { min: 0, title: 'Cable Cadet' },
  { min: 2, title: 'Strip Swinger' },
  { min: 4, title: 'Wind Reader' },
  { min: 6, title: 'Beacon Pilot' },
  { min: 8, title: 'Runway Shepherd' },
  { min: 10, title: 'Master of the Tow' },
  { min: 12, title: 'Legend of the Cable' },
];

let memoryFallback = null;

function emptyBook() {
  return {
    flights: 0,
    landings: 0,
    drops: 0,
    retows: 0,
    bestAnchor: 0,
    bestScore: 0,
    totalStars: 0,
    earned: {},
    pages: [],
  };
}

export function loadLogbook() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...emptyBook(), ...JSON.parse(raw) };
  } catch (err) {
    // Storage unavailable (file preview, private mode): fall through.
  }
  if (!memoryFallback) memoryFallback = emptyBook();
  return memoryFallback;
}

function saveLogbook(book) {
  memoryFallback = book;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(book));
  } catch (err) {
    // Keep the in-memory copy; the flight still counts this session.
  }
}

export function rankFor(book) {
  const count = Object.keys(book.earned || {}).length;
  let rank = RANKS[0];
  for (const r of RANKS) if (count >= r.min) rank = r;
  return { ...rank, badges: count, total: ACHIEVEMENTS.length };
}

// Snapshot the facts a flight will be judged by, from live state. Kept
// separate from recording so the shell can capture drop-time values
// (alignment, calm) that no longer exist by touchdown.
export function flightFacts(state, score, dropSnapshot) {
  const touchdown = state.touchdown || {};
  return {
    levelId: state.level?.id || '',
    levelName: state.level?.name || '',
    landed: state.phase === 'landed',
    releases: state.releases || 0,
    retows: state.retows || 0,
    anchorQuality: Math.round(state.anchorQuality || 0),
    bestAlignment: Math.round(dropSnapshot?.alignment ?? state.alignment ?? 0),
    calmAtDrop: dropSnapshot?.calm ?? 0,
    touchdownSink: Math.abs(touchdown.sink ?? 99),
    // judgeTouchdown reports centredness 0..1 across a 38 m strip;
    // convert back to metres off the centreline for the badge test.
    centreOffset: touchdown.centered === undefined
      ? 999
      : Math.round((1 - touchdown.centered) * 19),
    fuelLeft: Math.round(state.fuel ?? 0),
    stars: score?.stars ?? 0,
    total: score?.total ?? 0,
    time: Math.round(state.time || 0),
  };
}

// Record a finished flight. Returns the achievements newly earned by
// this flight so the shell can toast them one by one.
export function recordFlight(state, score, dropSnapshot) {
  const book = loadLogbook();
  const facts = flightFacts(state, score, dropSnapshot);
  book.flights += 1;
  if (facts.landed) book.landings += 1;
  book.drops += facts.releases;
  book.retows += facts.retows;
  book.bestAnchor = Math.max(book.bestAnchor, facts.anchorQuality);
  book.bestScore = Math.max(book.bestScore, facts.total);
  book.totalStars += facts.stars;

  const newly = [];
  for (const badge of ACHIEVEMENTS) {
    if (!book.earned[badge.id] && badge.test(facts)) {
      book.earned[badge.id] = {
        level: facts.levelName,
        score: facts.total,
      };
      newly.push(badge);
    }
  }

  book.pages.unshift({
    level: facts.levelName,
    landed: facts.landed,
    anchor: facts.anchorQuality,
    stars: facts.stars,
    score: facts.total,
    badges: newly.map((b) => b.name),
  });
  book.pages = book.pages.slice(0, 24);
  saveLogbook(book);
  return { book, facts, newly };
}

// --- Toasts ------------------------------------------------------------
// A small queue: each newly earned badge slides in at the lower left,
// holds, and fades. Purely presentational; driven by render time.
const toastQueue = [];
let toastStartedAt = null;

export function queueBadgeToasts(badges) {
  for (const badge of badges) toastQueue.push(badge);
}

export function drawBadgeToasts(ctx, width, height, time) {
  if (toastQueue.length === 0) {
    toastStartedAt = null;
    return;
  }
  if (toastStartedAt === null) toastStartedAt = time;
  const age = time - toastStartedAt;
  const HOLD = 3.6;
  if (age > HOLD) {
    toastQueue.shift();
    toastStartedAt = toastQueue.length ? time : null;
    return;
  }
  const badge = toastQueue[0];
  const slide = Math.min(1, age / 0.35);
  const fade = age > HOLD - 0.5 ? (HOLD - age) / 0.5 : 1;
  const w = 320;
  const h = 64;
  const x = 18 - (1 - slide) * (w + 30);
  const y = 196; // under the coach card, clear of the pendulum gauge
  void height;

  ctx.save();
  ctx.globalAlpha = Math.max(0, fade);
  ctx.shadowColor = 'rgba(4, 12, 24, 0.5)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(8, 20, 38, 0.88)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Medal.
  const mx = x + 34;
  const my = y + h / 2;
  ctx.beginPath();
  ctx.arc(mx, my, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(mx, my, 12.5, 0, Math.PI * 2);
  ctx.fillStyle = '#fbbf24';
  ctx.fill();
  drawStar(ctx, mx, my, 8, '#92400e');

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('LOGBOOK BADGE EARNED', x + 62, y + 22);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(badge.name, x + 62, y + 42);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
  ctx.font = '500 11px system-ui, sans-serif';
  ctx.fillText(badge.detail, x + 62, y + 57);
  ctx.restore();
}

function drawStar(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// One-line career summary for the title / select screens.
export function logbookSummaryLine() {
  const book = loadLogbook();
  const rank = rankFor(book);
  if (book.flights === 0) {
    return 'Logbook empty — your first drop writes page one.';
  }
  return `${rank.title} · ${rank.badges}/${rank.total} badges · `
    + `${book.landings} landings on runways you towed · best anchor ${book.bestAnchor}%`;
}
