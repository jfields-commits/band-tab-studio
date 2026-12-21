/**
 * The "drift" variant: a player who speeds up and slows down (pitch untouched, so it is rendered from warped note times,
 * not resampled). A note written at source time s is played at driftInv(s); the take as a whole is c = 1 % fast.
 */
export const DRIFT = { c: 0.01, A: 0.03, P: 7 };
const tau = (t: number) => t * (1 + DRIFT.c) + DRIFT.A * Math.sin((2 * Math.PI * t) / DRIFT.P);
export function driftInv(s: number): number {
  let lo = 0, hi = s + 1;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (tau(mid) < s) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
