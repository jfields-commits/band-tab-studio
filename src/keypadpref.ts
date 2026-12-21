/** Phone fret keypad preference. Hidden by default; the old 'bts-keypad' key (default open) is deliberately ignored. */
export const KEYPAD_KEY = 'bts-keypad2';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export function keypadOpen(store: Store | null = typeof localStorage !== 'undefined' ? localStorage : null): boolean {
  try { return store?.getItem(KEYPAD_KEY) === 'on'; } catch { return false; }
}
export function saveKeypadOpen(v: boolean, store: Store | null = typeof localStorage !== 'undefined' ? localStorage : null) {
  try { store?.setItem(KEYPAD_KEY, v ? 'on' : 'off'); } catch { /* ignore */ }
}
