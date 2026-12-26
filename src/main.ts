import { importAccept } from './import-accept';
import './style.css';
import './score-reader.css';
import { setToken } from './auth-fetch';
import { applyTheme, themePicker } from './themes';
import * as Y from 'yjs';
import { SongStore, toB64 } from './store';
applyTheme();
import { startUpdateCheck } from './update-check';
startUpdateCheck();
import { initDesktopTheme } from './desktop';
initDesktopTheme();
import { initPicky } from './picky';
import { initDesktop98Theme } from './desktop98';
initDesktop98Theme();
import { initPlatinumTheme } from './platinum';
initPlatinumTheme();
import { initRigTheme } from './rig';
initRigTheme();
import { initConsoleTheme } from './console';
initConsoleTheme();
import { initFrutigerTheme } from './frutiger';
initFrutigerTheme();
import { h, toast, promptText, confirmBox, modal, popupMenu } from './ui';
import './practice.css';
import './hq/hq.css';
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
    h('div', { class: 'logo' }, '🎸 ', h('span', { class: 'logo-text' }, 'Tabulous')),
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
    h('div', { class: 'logo' }, '🎸 Tabulous'),
    h('p', { class: 'muted' }, 'Write and play your band’s songs together.'),
    name, pass, err,
    h('button', { class: 'primary big', onclick: go }, 'Enter'),
  )));
  setTimeout(() => (name.value ? pass : name).focus(), 30);
}

function route() {
  initPicky();
  const m = /^#\/song\/([a-z0-9]+)(\/hq)?/.exec(location.hash);
  if (m) void openSong(m[1], !!m[2]); else void showLibrary();
}
window.addEventListener('hashchange', () => { if (user) route(); });

let libQuery = '';

async function showLibrary() {
  editor?.destroy(); editor = null;
  app.innerHTML = '';
  const list = h('div', { class: 'song-list', role: 'list', 'aria-label': 'Songs' }, h('p', { class: 'muted' }, 'Loading songs…'));
  const deletedLink = h('div', { class: 'lib-deleted' });
  const newSong = async (template: 'blank' | 'example') => {
    const title = template === 'example' ? 'Example riff (Drop D)' : await promptText('New song', '', 'Song title');
    if (title === null) return;
    const meta = await api('/api/songs', { method: 'POST', body: JSON.stringify({ title: title.trim() || 'New song' }) });
    sessionStorage.setItem('bts-seed-' + meta.id, template);
    location.hash = `#/song/${meta.id}`;
  };
  const importInput = h('input', { type: 'file', accept: importAccept(), multiple: true, style: 'display:none' }) as HTMLInputElement;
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
  const search = h('input', { class: 'lib-search', type: 'search', placeholder: 'Search songs, sections, notes…', 'aria-label': 'Search songs', value: libQuery });
  app.append(h('div', { class: 'library' }, importInput,
    h('header', { class: 'lib-top' },
      h('div', { class: 'logo' }, '🎸 Tabulous'),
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
    h('div', { class: 'lib-searchrow' }, search),
    list,
    deletedLink,
  ));
  let data: { songs: any[]; trash: any[] };
  for (const d of hqDisposers.splice(0)) d();
  // the newest HQ render of each song, fetched alongside the songs (a failure just means no 🎧 marks)
  const latestP: Promise<Record<string, any>> = import('./hq/api').then((m) => m.latestAll()).catch(() => ({}));
  try { data = await api('/api/songs'); } catch (e) { if ((e as Error).message !== 'auth') list.textContent = 'Could not load songs.'; return; }
  hqLatest = await latestP;
  const songs = data.songs;
  const trash = data.trash ?? [];
  songsCache = songs.map((x: any) => x.title);
  libTitles = new Map(songs.map((x: any) => [x.id, x.title]));
  // only there when something was deleted, so the menu stays clean and a deleted song can still be brought back
  if (trash.length) deletedLink.append(h('button', { class: 'ghost', onclick: () => openDeleted(trash) }, `Recently deleted (${trash.length})`));
  const render = () => {
    list.innerHTML = '';
    const q = libQuery.trim().toLowerCase();
    // branches sit right under their song
    const mains = songs.filter((s: any) => !s.branchOf || !songs.some((m: any) => m.id === s.branchOf));
    const ordered = mains.flatMap((m: any) => [m, ...songs.filter((b: any) => b.branchOf === m.id)]);
    const shown = ordered.map((s: any) => ({ s, hit: q ? matchSong(s, q) : '' })).filter((x: any) => !q || x.hit);
    if (!songs.length) { list.append(h('div', { class: 'empty' }, h('p', null, 'No songs yet.'), h('button', { class: 'primary', onclick: () => newSong('example') }, 'Start with the example song'))); return; }
    if (!shown.length) { list.append(h('p', { class: 'muted' }, `No song matches "${libQuery.trim()}".`)); return; }
    for (const { s, hit } of shown) list.append(songRow(s, hit && hit !== 'title' ? hit : ''));
  };
  search.addEventListener('input', () => { libQuery = search.value; render(); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') (list.querySelector('a.song-info') as HTMLElement | null)?.click(); });
  render();
}

/** Where a search matches a song: 'title', or a short description of the match inside it */
function matchSong(s: any, q: string): string {
  if (String(s.title).toLowerCase().includes(q)) return 'title';
  const ix = s.index ?? {};
  const sec = (ix.sections ?? []).find((x: string) => x.toLowerCase().includes(q));
  if (sec) return `Section: ${sec}`;
  const txt = (ix.texts ?? []).find((x: string) => x.toLowerCase().includes(q));
  if (txt) return `Note: "${txt}"`;
  if (String(ix.notes ?? '').toLowerCase().includes(q)) return 'In the song notes';
  if (String(s.by ?? '').toLowerCase().includes(q)) return `Edited by ${s.by}`;
  return '';
}

let libTitles = new Map<string, string>();
const songsMetaTitle = (id: string) => libTitles.get(id) ?? 'a song';
/** Newest HQ render per song (from /api/renders?latest=1) and the players currently open on the list */
let hqLatest: Record<string, any> = {};
const hqDisposers: (() => void)[] = [];

/** 🎧 on a song row: with a render it opens the player under the row, without one it goes to the song's "Render HQ audio" dialog */
function hqButton(s: any, row: () => HTMLElement) {
  const m = hqLatest[s.id];
  const edited = !!m && (s.updated ?? 0) > (m.songUpdated ?? 0);
  const btn = h('button', { class: 'mini hq-btn' + (m ? '' : ' none'), title: m ? `HQ render by ${m.by}, ${timeAgo(m.at)}${edited ? '. The song was edited since.' : ''}` : 'Render HQ audio…', 'aria-label': m ? `Play the HQ render of ${s.title}` : `Render HQ audio of ${s.title}`, 'aria-expanded': 'false',
    onclick: async () => {
      if (!m) { location.hash = `#/song/${s.id}/hq`; return; }
      const open = row().nextElementSibling as HTMLElement | null;
      if (open?.classList.contains('hq-inline')) { open.remove(); btn.setAttribute('aria-expanded', 'false'); return; }
      btn.setAttribute('aria-expanded', 'true');
      const { hqPlayer } = await import('./hq/panel');
      const { listRenders } = await import('./hq/api');
      const renders = await listRenders(s.id).catch(() => [m]);
      const p = hqPlayer({ song: s.id, renders: renders.length ? renders : [m], staleness: (r) => ((s.updated ?? 0) > (r.songUpdated ?? 0) ? 'edited' : null), onRender: () => { location.hash = `#/song/${s.id}/hq`; } });
      hqDisposers.push(p.dispose);
      row().after(h('div', { class: 'hq-inline' }, p.el));
    } }, '🎧', m && edited ? h('span', { class: 'hq-dot' }) : null);
  return btn;
}

/** ⋯ on a song row: rename, duplicate, move to Trash */
function moreButton(s: any) {
  const rename = async () => {
    const t = await promptText('Rename song', s.title); if (!t) return;
    await api('/api/songs', { method: 'PATCH', body: JSON.stringify({ id: s.id, title: t.trim() }) }); void showLibrary();
  };
  const duplicate = async () => {
    const copy = await api('/api/songs', { method: 'POST', body: JSON.stringify({ title: s.title + ' (copy)' }) });
    sessionStorage.setItem('bts-seed-' + copy.id, 'copy:' + s.id);
    location.hash = `#/song/${copy.id}`;
  };
  const trash = async () => {
    try { await api('/api/songs?id=' + s.id, { method: 'DELETE' }); } catch (e) { if ((e as Error).message !== 'auth') toast("Couldn't delete the song. Try again."); return; }
    toast(`"${s.title}" deleted`, 7000, { label: 'Undo', onClick: () => void restoreSong(s) });
    if (!editor) void showLibrary();
  };
  const btn: HTMLElement = h('button', { class: 'mini more-btn', title: 'More', 'aria-label': `More for ${s.title}`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => popupMenu(btn, [
    { label: '✎ Rename', onClick: () => void rename() },
    { label: '⧉ Duplicate', onClick: () => void duplicate() },
    { label: '🗑 Delete', danger: true, onClick: () => void trash() },
  ]) }, '⋯');
  return btn;
}

function songRow(s: any, hit: string) {
  // the title is a real link, so Tab reaches it and Enter opens the song; the whole row stays clickable
  const row: HTMLElement = h('div', { class: 'song' + (s.branchOf ? ' branch' : ''), role: 'listitem', onclick: () => { location.hash = `#/song/${s.id}`; } },
    h('a', { class: 'song-info', href: `#/song/${s.id}`, onclick: (e: Event) => { e.stopPropagation(); } }, h('b', null, s.branchOf ? `🌿 ${s.branchName ?? s.title}` : s.title),
      s.branchOf ? h('small', { class: 'song-branchof' }, `Branch of ${songsMetaTitle(s.branchOf)}`) : null,
      h('small', null, `Edited ${timeAgo(s.updated)}${s.by ? ' by ' + s.by : ''}`), hit ? h('small', { class: 'song-hit' }, hit) : null,
      hqLatest[s.id] ? h('small', { class: 'song-hq' }, `🎧 HQ render, ${timeAgo(hqLatest[s.id].at)}`, (s.updated ?? 0) > (hqLatest[s.id].songUpdated ?? 0) ? h('span', { class: 'hq-badge' }, 'Edited since render') : null) : null),
    h('div', { class: 'song-actions', onclick: (e: Event) => e.stopPropagation() },
      hqButton(s, () => row),
      moreButton(s)),
  );
  return row;
}

async function restoreSong(s: any) {
  try {
    await api('/api/songs', { method: 'PATCH', body: JSON.stringify({ id: s.id, restore: true }) });
    toast(`"${s.title}" is back`);
    if (!editor) void showLibrary();
    return true;
  } catch (e) { if ((e as Error).message !== 'auth') toast("Couldn't restore the song. Try again."); return false; }
}

/** Deleted songs: bring one back, or erase it for good */
function openDeleted(trash: any[]) {
  const body = h('div', { class: 'lib-panel' }, h('p', { class: 'hint' }, 'Deleted songs stay here until someone restores them or deletes them forever.'));
  const close = modal('Recently deleted', body, [{ label: 'Close', onClick: () => true }]);
  for (const s of trash) {
    body.append(h('div', { class: 'trash-row' },
      h('div', { class: 'song-info' }, h('b', null, s.title), h('small', null, `Deleted ${timeAgo(s.deleted.at)} by ${s.deleted.by}`)),
      h('div', { class: 'song-actions' },
        h('button', { class: 'primary', 'aria-label': `Restore ${s.title}`, onclick: async () => { if (await restoreSong(s)) close(); } }, 'Restore'),
        h('button', { class: 'danger', 'aria-label': `Delete ${s.title} forever`, onclick: async () => {
          if (!(await confirmBox('Delete forever?', `"${s.title}" and all its versions will be erased for the whole band. This can't be undone.`, 'Delete forever'))) return;
          try { await api('/api/songs?forever=1&id=' + s.id, { method: 'DELETE' }); } catch (e) { if ((e as Error).message !== 'auth') toast("Couldn't delete the song. Try again."); return; }
          close(); void showLibrary();
        } }, 'Delete forever'))));
  }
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

async function openSong(id: string, hq = false) {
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
  ed.meta = meta;
  try { await ed.start(); } catch { /* shown by editor */ }
  if (hq) {
    // "Render HQ audio…" on the main menu: open the dialog and start. The address goes back to the plain song link first.
    history.replaceState(null, '', `#/song/${id}`);
    void ed.openHqRender(true);
  }
}

/** Read another song's current content (used by Duplicate) */
async function loadSnapshotOf(songId: string, title: string) {
  const { loadSnapshot } = await import('./snapshot');
  return { ...(await loadSnapshot(songId)), title };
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
