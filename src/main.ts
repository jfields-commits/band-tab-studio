import './style.css';
import { setToken } from './auth-fetch';
import { applyTheme, themePicker } from './themes';
import * as Y from 'yjs';
import { SongStore, toB64 } from './store';
applyTheme();
import { startUpdateCheck } from './update-check';
startUpdateCheck();
import { initDesktopTheme } from './desktop';
initDesktopTheme();
import { initDesktop98Theme } from './desktop98';
initDesktop98Theme();
import { initPlatinumTheme } from './platinum';
initPlatinumTheme();
import { initRigTheme } from './rig';
initRigTheme();
import { initConsoleTheme } from './console';
initConsoleTheme();
import { h, toast, promptText, confirmBox, modal } from './ui';
import type { Editor } from './editor';

const app = document.getElementById('app')!;
let user = '';
let editor: Editor | null = null;

async function api(path: string, init?: RequestInit) {
  const r = await fetch(path, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  if (r.status === 401) { showLogin(); throw new Error('auth'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Request failed');
  return r.json();
}

async function boot() {
  try {
    const r = await fetch('/api/auth/me');
    const d = await r.json();
    if (!d.setup) return showSetup();
    if (!d.user) return showLogin();
    user = d.user;
    route();
  } catch {
    app.innerHTML = '';
    app.append(h('div', { class: 'center' }, h('div', { class: 'card' }, h('h2', null, 'Can’t reach the server'), h('p', null, 'Check your connection and reload.'))));
  }
}

function showSetup() {
  app.innerHTML = '';
  app.append(h('div', { class: 'center' }, h('div', { class: 'card wide' },
    h('div', { class: 'logo' }, '🎸 ', h('span', { class: 'logo-text' }, 'Band Tab Studio')),
    h('h2', null, 'One more setup step'),
    h('p', null, 'The band passcode isn’t set yet. In Netlify, open this project → Project configuration → Environment variables, and add:'),
    h('ul', null,
      h('li', null, h('code', null, 'BAND_PASSCODE'), ' – the passcode you and your bandmates will type'),
      h('li', null, h('code', null, 'SESSION_SECRET'), ' – any long random text (30+ characters)')),
    h('p', null, 'Then trigger a new deploy (Deploys → Trigger deploy) and reload this page.'),
  )));
}

function showLogin() {
  editor?.destroy(); editor = null;
  app.innerHTML = '';
  const name = h('input', { placeholder: 'Your name (your bandmates see this)', value: localStorage.getItem('bts-name') ?? '', autocomplete: 'nickname', maxlength: '40' });
  const pass = h('input', { type: 'password', placeholder: 'Band passcode', autocomplete: 'current-password' });
  const err = h('div', { class: 'err' });
  const go = async () => {
    err.textContent = '';
    if (!name.value.trim()) { err.textContent = 'Enter your name so the band knows who’s editing'; return; }
    const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: pass.value, name: name.value.trim() }) });
    if (!r.ok) { err.textContent = r.status === 401 ? 'Wrong passcode' : r.status === 429 ? 'Too many wrong tries. Wait 15 minutes.' : 'Could not sign in'; return; }
    localStorage.setItem('bts-name', name.value.trim());
    const d = await r.json();
    setToken(d.token);
    user = d.user;
    route();
  };
  pass.addEventListener('keydown', (e) => { if (e.key === 'Enter') void go(); });
  app.append(h('div', { class: 'center' }, h('div', { class: 'card' },
    h('div', { class: 'logo' }, '🎸 Band Tab Studio'),
    h('p', { class: 'muted' }, 'Write and play your band’s songs together.'),
    name, pass, err,
    h('button', { class: 'primary big', onclick: go }, 'Enter'),
  )));
  setTimeout(() => (name.value ? pass : name).focus(), 30);
}

function route() {
  const m = /^#\/song\/([a-z0-9]+)/.exec(location.hash);
  if (m) void openSong(m[1]); else void showLibrary();
}
window.addEventListener('hashchange', () => { if (user) route(); });

async function showLibrary() {
  editor?.destroy(); editor = null;
  app.innerHTML = '';
  const list = h('div', { class: 'song-list', role: 'list', 'aria-label': 'Songs' }, h('p', { class: 'muted' }, 'Loading songs…'));
  const newSong = async (template: 'blank' | 'example') => {
    const title = template === 'example' ? 'Example riff (Drop D)' : await promptText('New song', '', 'Song title');
    if (title === null) return;
    const meta = await api('/api/songs', { method: 'POST', body: JSON.stringify({ title: title.trim() || 'New song' }) });
    sessionStorage.setItem('bts-seed-' + meta.id, template);
    location.hash = `#/song/${meta.id}`;
  };
  const importInput = h('input', { type: 'file', accept: '.gp,.gpx,.gp5,.gp4,.gp3,.musicxml,.xml,.mxl', multiple: true, style: 'display:none' }) as HTMLInputElement;
  importInput.addEventListener('change', async () => {
    const files = [...(importInput.files ?? [])];
    importInput.value = '';
    let firstId: string | null = null;
    for (const f of files) {
      try {
        toast(`Importing ${f.name}…`);
        const { importFile } = await import('./importers');
        const { song, skipped } = await importFile(f);
        const meta = await api('/api/songs', { method: 'POST', body: JSON.stringify({ title: song.title }) });
        // save the imported song to the band's storage right away, so it's there on every device
        const store = new SongStore();
        store.replaceAll(song);
        const r = await fetch('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ song: meta.id, update: toB64(Y.encodeStateAsUpdate(store.doc)) }) });
        if (!r.ok) { sessionStorage.setItem('bts-import-' + meta.id, JSON.stringify(song)); sessionStorage.setItem('bts-seed-' + meta.id, 'import'); }
        else sessionStorage.setItem('bts-seed-' + meta.id, 'imported');
        if (skipped.length) sessionStorage.setItem('bts-import-note-' + meta.id, skipped.join(' · '));
        firstId ??= meta.id;
      } catch (e) { toast((e as Error).message || `Couldn't import ${f.name}`); }
    }
    if (files.length === 1 && firstId) location.hash = `#/song/${firstId}`;
    else if (firstId) { toast(`Imported ${files.length} songs.`); void showLibrary(); }
  });
  app.append(h('div', { class: 'library' }, importInput,
    h('header', { class: 'lib-top' },
      h('div', { class: 'logo' }, '🎸 Band Tab Studio'),
      h('div', { class: 'spacer' }),
      h('button', { class: 'ghost feedback-btn', title: 'Report a bug or suggest a feature', onclick: () => openFeedback(songsCache) }, '💬', h('span', { class: 'fb-label' }, ' Bug / idea')),
      themePicker(),
      h('span', { class: 'muted who' }, h('span', { class: 'who-label' }, 'Signed in as '), user),
      h('button', { class: 'ghost signout', onclick: async () => { await fetch('/api/auth/logout', { method: 'POST' }); setToken(null); showLogin(); } }, 'Sign out')),
    h('div', { class: 'lib-actions' },
      h('h2', null, 'Songs'),
      h('div', { class: 'spacer' }),
      h('button', { onclick: () => importInput.click(), title: 'Import Guitar Pro or MusicXML files, e.g. the Guitar Pro files Songsterr exports' }, '⇪ Import tab'),
      h('button', { onclick: () => newSong('example') }, '+ Example song'),
      h('button', { class: 'primary', onclick: () => newSong('blank') }, '+ New song')),
    list,
  ));
  try {
    const { songs } = await api('/api/songs');
    songsCache = songs.map((x: any) => x.title);
    list.innerHTML = '';
    if (!songs.length) list.append(h('div', { class: 'empty' }, h('p', null, 'No songs yet.'), h('button', { class: 'primary', onclick: () => newSong('example') }, 'Start with the example song')));
    for (const s of songs) {
      // the title is a real link, so Tab reaches it and Enter opens the song; the whole row stays clickable
      list.append(h('div', { class: 'song', role: 'listitem', onclick: () => { location.hash = `#/song/${s.id}`; } },
        h('a', { class: 'song-info', href: `#/song/${s.id}`, onclick: (e: Event) => e.stopPropagation() }, h('b', null, s.title), h('small', null, `Edited ${timeAgo(s.updated)}${s.by ? ' by ' + s.by : ''}`)),
        h('div', { class: 'song-actions', onclick: (e: Event) => e.stopPropagation() },
          h('button', { class: 'mini', title: 'Rename', 'aria-label': `Rename ${s.title}`, onclick: async () => {
            const t = await promptText('Rename song', s.title); if (!t) return;
            await api('/api/songs', { method: 'PATCH', body: JSON.stringify({ id: s.id, title: t.trim() }) }); void showLibrary();
          } }, '✎'),
          h('button', { class: 'mini', title: 'Duplicate', 'aria-label': `Duplicate ${s.title}`, onclick: async () => {
            const copy = await api('/api/songs', { method: 'POST', body: JSON.stringify({ title: s.title + ' (copy)' }) });
            sessionStorage.setItem('bts-seed-' + copy.id, 'copy:' + s.id);
            location.hash = `#/song/${copy.id}`;
          } }, '⧉'),
          h('button', { class: 'mini danger', title: 'Delete', 'aria-label': `Delete ${s.title}`, onclick: async () => {
            if (!(await confirmBox('Delete song?', `"${s.title}" will be deleted for the whole band. This can’t be undone.`))) return;
            await api('/api/songs?id=' + s.id, { method: 'DELETE' }); void showLibrary();
          } }, '🗑')),
      ));
    }
  } catch (e) { if ((e as Error).message !== 'auth') list.textContent = 'Could not load songs.'; }
}

let songsCache: string[] = [];

/** Bug report / feature idea: goes to the band's list here and to Netlify Forms, where Claude picks it up */
function openFeedback(songs: string[]) {
  const kind = h('select', null, h('option', { value: 'bug' }, '🐞 Something is broken'), h('option', { value: 'feature' }, '✨ Feature idea'));
  const title = h('input', { maxlength: '120', placeholder: 'One line, like "Drums go out of sync on my phone"' });
  const details = h('textarea', { rows: '5', placeholder: 'What happened, what you expected, and how to make it happen again. For ideas: what it should do.' });
  const song = h('select', null, h('option', { value: '' }, 'Not about one song'), ...songs.map((t) => h('option', { value: t }, t)));
  const recent = h('div', { class: 'fb-recent' }, h('p', { class: 'muted' }, 'Loading recent requests…'));
  const body = h('div', { class: 'fb-form' },
    h('label', null, 'Type', kind),
    h('label', null, 'Title', title),
    h('label', null, 'Details', details),
    h('label', null, 'Song (optional)', song),
    h('p', { class: 'hint' }, 'Claude reads these and works on them. Be specific; screenshots help (describe them here or send them to Joe).'),
    h('div', { class: 'section-label' }, 'Recent requests'),
    recent);
  modal('Report a bug or suggest a feature', body, [
    { label: 'Cancel', onClick: () => true },
    { label: 'Send', primary: true, onClick: async () => {
      if (!title.value.trim()) { title.focus(); toast('Give it a short title'); return false; }
      const payload = { kind: kind.value, title: title.value.trim(), details: details.value.trim(), song: song.value };
      try {
        await api('/api/feedback', { method: 'POST', body: JSON.stringify(payload) });
        // Netlify Forms copy, which Claude reads
        const form = new URLSearchParams({ 'form-name': 'band-feedback', ...payload, from: user, 'bot-field': '' });
        await fetch('/', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString() }).catch(() => null);
        toast('Sent. Thanks!');
        return true;
      } catch { toast("Couldn't send. Try again."); return false; }
    } },
  ]);
  api('/api/feedback').then(({ items }) => {
    recent.innerHTML = '';
    if (!items.length) { recent.append(h('p', { class: 'muted' }, 'Nothing yet.')); return; }
    for (const it of items.slice(0, 8)) recent.append(h('div', { class: 'fb-item' },
      h('span', { class: 'fb-kind' }, it.kind === 'feature' ? '✨' : '🐞'),
      h('div', null, h('b', null, it.title), h('small', null, `${it.from} · ${timeAgo(it.at)}${it.song ? ' · ' + it.song : ''}`))));
  }).catch(() => { recent.innerHTML = ''; });
}

async function openSong(id: string) {
  editor?.destroy(); editor = null;
  app.innerHTML = '';
  app.append(h('div', { class: 'center' }, h('p', { class: 'muted' }, 'Opening song…')));
  let meta: any;
  try {
    const { songs } = await api('/api/songs');
    meta = songs.find((s: any) => s.id === id);
  } catch { return; }
  if (!meta) { toast('That song was deleted'); location.hash = ''; return; }
  const seedKind = sessionStorage.getItem('bts-seed-' + id);
  sessionStorage.removeItem('bts-seed-' + id);
  const { exampleSong, blankSong } = await import('./seed');
  let seed = null;
  if (seedKind === 'example') seed = exampleSong();
  else if (seedKind === 'blank') seed = blankSong(meta.title);
  else if (seedKind?.startsWith('copy:')) seed = await loadSnapshotOf(seedKind.slice(5), meta.title);
  if (seedKind === 'import' || seedKind === 'imported') {
    if (seedKind === 'import') { try { seed = JSON.parse(sessionStorage.getItem('bts-import-' + id) || 'null'); } catch { seed = null; } }
    sessionStorage.removeItem('bts-import-' + id);
    const note = sessionStorage.getItem('bts-import-note-' + id);
    sessionStorage.removeItem('bts-import-note-' + id);
    setTimeout(() => toast(note ? `Imported. Heads up: ${note}` : 'Imported. Check the tones on each track.'), 1500);
  }
  const { Editor } = await import('./editor');
  const ed = new Editor(id, meta.title, user, seed);
  editor = ed;
  app.innerHTML = '';
  app.append(ed.root);
  ed.onExit = () => { location.hash = ''; };
  try { await ed.start(); } catch { /* shown by editor */ }
}

/** Read another song's current content (used by Duplicate) */
async function loadSnapshotOf(songId: string, title: string) {
  const { SongStore } = await import('./store');
  const { SyncProvider } = await import('./sync');
  const s = new SongStore();
  const p = new SyncProvider(songId, s);
  await (p as any).pull();
  const snap = s.snap();
  return { ...snap, title };
}

function timeAgo(ts: number) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const hr = Math.round(m / 60);
  if (hr < 24) return `${hr} h ago`;
  return new Date(ts).toLocaleDateString();
}

void boot();
