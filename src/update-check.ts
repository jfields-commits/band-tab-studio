// Tells people when a newer version of the app has gone live while they have it open.
import { asset } from './base';

declare const __BUILD_ID__: string;

const EVERY_MS = 2 * 60 * 1000;
let shown = false;

async function latestBuild(): Promise<string | null> {
  try {
    const r = await fetch(asset('/version.json') + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return null;
    return (await r.json()).build ?? null;
  } catch { return null; }
}

function showBanner() {
  if (shown) return;
  shown = true;
  const bar = document.createElement('div');
  bar.className = 'update-bar';
  bar.setAttribute('role', 'status');
  const msg = document.createElement('span');
  msg.textContent = 'A new update is available';
  const reload = document.createElement('button');
  reload.className = 'primary';
  reload.textContent = 'Reload';
  reload.addEventListener('click', () => location.reload());
  const later = document.createElement('button');
  later.className = 'ghost';
  later.textContent = 'Later';
  later.title = 'Remind me in 15 minutes.';
  later.addEventListener('click', () => { bar.remove(); shown = false; snoozeUntil = Date.now() + 15 * 60 * 1000; });
  bar.append(msg, reload, later);
  document.body.append(bar);
}

let snoozeUntil = 0;
async function check() {
  if (shown || Date.now() < snoozeUntil || document.hidden) return;
  const b = await latestBuild();
  if (b && typeof __BUILD_ID__ === 'string' && b !== __BUILD_ID__) showBanner();
}

export function startUpdateCheck() {
  if (location.hostname === 'localhost' && !location.search.includes('updatecheck')) return;
  const preview = location.hostname === '127.0.0.1' && location.port === '18888';
  if (preview) document.title = 'Tabulous Preview';
  setInterval(check, preview ? 5000 : EVERY_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void check(); });
  (globalThis as any).__checkForUpdate = check;
}
