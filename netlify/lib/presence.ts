// Who is in a song right now. Each open copy of a song (a "client") sends a heartbeat about every 5 s;
// a record older than PRESENCE_TTL means that copy went away without saying so (laptop lid closed, crash,
// lost connection). When a copy leaves on purpose it writes a "left" marker with its heartbeat counter
// (seq). A heartbeat that was already on its way when the person left carries a lower or equal seq and is
// ignored, so it can't bring them back as a frozen cursor. Coming back sends a higher seq.
export const PRESENCE_TTL = 12_000;
export const LEFT_TTL = 120_000;

export interface PresRec { client: string; name: string; color: string; track: number; bar: number; beat: number; string: number; idle: number; ts: number; seq?: number }
export interface LeftRec { client: string; seq?: number; ts: number }

export function livePresence(recs: (PresRec | null | undefined)[], lefts: (LeftRec | null | undefined)[], now: number): PresRec[] {
  const left = new Map<string, LeftRec>();
  for (const l of lefts) if (l && now - l.ts < LEFT_TTL) left.set(l.client, l);
  return recs.filter((p): p is PresRec => {
    if (!p || now - p.ts >= PRESENCE_TTL) return false;
    const l = left.get(p.client);
    if (!l) return true;
    // new clients compare heartbeat counters; older ones (no seq) compare times
    if (typeof l.seq === 'number' && typeof p.seq === 'number') return p.seq > l.seq;
    return p.ts > l.ts;
  });
}
