// Main-menu song list logic (no DOM): sorting, pins, row labels and search.
export interface LibSong {
  id: string; title: string; updated?: number; by?: string;
  index?: { sections?: string[]; texts?: string[]; notes?: string; tempo?: number; tuning?: string };
}
export const SORTS = [
  { id: 'edited', label: 'Recently edited' },
  { id: 'name', label: 'Name' },
  { id: 'tempo', label: 'Tempo' },
] as const;
export type SortKey = (typeof SORTS)[number]['id'];

// pins and the sort choice belong to this device only
const SORT_KEY = 'bts-sort';
const PINS_KEY = 'bts-pins';
export function loadSort(): SortKey {
  try { const v = localStorage.getItem(SORT_KEY); return SORTS.find((s) => s.id === v)?.id ?? 'edited'; } catch { return 'edited'; }
}
export function saveSort(sort: SortKey) { try { localStorage.setItem(SORT_KEY, sort); } catch { /* ignore */ } }
export function loadPins(): Set<string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(PINS_KEY) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch { return new Set(); }
}
export function savePins(pins: Set<string>) { try { localStorage.setItem(PINS_KEY, JSON.stringify([...pins])); } catch { /* ignore */ } }

/** Pinned songs first, each group in the chosen order. Tempo runs slow to fast, songs without one last. */
export function sortSongs<T extends LibSong>(songs: T[], sort: SortKey, pins: Set<string>): T[] {
  const recent = (a: T, b: T) => (b.updated ?? 0) - (a.updated ?? 0);
  const by: Record<SortKey, (a: T, b: T) => number> = {
    edited: recent,
    name: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }),
    tempo: (a, b) => (a.index?.tempo || Infinity) - (b.index?.tempo || Infinity) || recent(a, b),
  };
  return [...songs].sort((a, b) => Number(pins.has(b.id)) - Number(pins.has(a.id)) || by[sort](a, b) || 0);
}

/** "Drop D · 140 BPM", leaving out whatever the song doesn't have */
export function tuneLabel(s: LibSong): string {
  return [s.index?.tuning, s.index?.tempo ? `${Math.round(s.index.tempo)} BPM` : ''].filter(Boolean).join(' · ');
}

/** Where a search matches a song: 'title' or 'tuning' (both already on the row), or a description of the match inside it */
export function matchSong(s: LibSong, q: string): string {
  if (s.title.toLowerCase().includes(q)) return 'title';
  const ix = s.index ?? {};
  if ((ix.tuning ?? '').toLowerCase().includes(q)) return 'tuning';
  const sec = (ix.sections ?? []).find((x) => x.toLowerCase().includes(q));
  if (sec) return `Section: ${sec}`;
  const txt = (ix.texts ?? []).find((x) => x.toLowerCase().includes(q));
  if (txt) return `Note: "${txt}"`;
  if ((ix.notes ?? '').toLowerCase().includes(q)) return 'In the song notes';
  if ((s.by ?? '').toLowerCase().includes(q)) return `Edited by ${s.by}`;
  return '';
}
