// Deterministic seeded randomness: every valley, tree and cloud is the same
// on every machine and every run, so screenshots and self-tests reproduce.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export function hashNoise(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function smoothNoise(n) {
  const i = Math.floor(n);
  const f = n - i;
  const u = f * f * (3 - 2 * f);
  return hashNoise(i) * (1 - u) + hashNoise(i + 1) * u;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;

export function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingVector(heading) {
  return { x: Math.sin(heading), y: Math.cos(heading) };
}

export function rightVector(heading) {
  return { x: Math.cos(heading), y: -Math.sin(heading) };
}
