import { importAccept } from './import-accept';
import './style.css';
import { setToken } from './auth-fetch';
import { applyTheme, currentTheme, themeList } from './themes';
import { SORTS, SortKey, loadPins, loadSort, matchSong, savePins, saveSort, sortSongs, tuneLabel } from './library';
import * as Y from 'yjs';
import { SongStore, toB64 } from './store';
applyTheme();
import { DEMO, VERSION } from './base';
import { startUpdateCheck } from './update-check';
startUpdateCheck();
import { initDesktopTheme } from './desktop';
initDesktopTheme();
import { initPicky } from './picky';
import { initConsoleTheme } from './console';
initConsoleTheme();
import { initFrutigerTheme } from './frutiger';
initFrutigerTheme();
import { initMetroTheme } from './metro';
initMetroTheme();
import { initMacTheme } from './mac';
initMacTheme();
import { h, toast, promptText, confirmBox, modal, popupMenu } from './ui';
import './practice.css';
import { initIconPicker, installed, openIconPicker } from './appicon';
import { icon, logo } from './icons';
import type { Editor } from './editor';
import type { FarmGame } from './farm/farm';
import { type FarmKey, farmKey, readyCrops, setFarmKey } from './farm/key';

const app = document.getElementById('app')!;
let user = '';
let editor: Editor | null = null;
let farm: FarmGame | null = null;
const leaveFarm = () => { leaveGate(); farm?.destroy(); farm = null; };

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
    logo(),
    h('h2', null, 'One more setup step'),
    h('p', null, 'The band passcode isn’t set yet. In Netlify, open this project → Project configuration → Environment variables, and add:'),
    h('ul', null,
      h('li', null, h('code', null, 'BAND_PASSCODE'), ' – the passcode you and your bandmates will type'),
      h('li', null, h('code', null, 'SESSION_SECRET'), ' – any long random text (30+ characters)')),
    h('p', null, 'Then trigger a new deploy (Deploys → Trigger deploy) and reload this page.'),
  )));
}

function showLogin() {
  leaveFarm();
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
    logo(),
    h('p', { class: 'muted' }, 'Write and play your band’s songs together.'),
    name, pass, err,
    h('button', { class: 'primary big', onclick: go }, 'Enter'),
    !installed() && h('button', { type: 'button', class: 'ghost', onclick: openIconPicker }, 'Choose an app icon'),
    h('div', { class: 'app-version' }, VERSION),
  )));
  if (!document.querySelector('.modal-back')) setTimeout(() => (name.value ? pass : name).focus(), 30);
}

function route() {
  initPicky();
  const m = /^#\/song\/([a-z0-9]+)/.exec(location.hash);
  if (m) void openSong(m[1]); else if (location.hash === '#/farm') void openFarm(); else void showLibrary();
}
window.addEventListener('hashchange', () => { if (user && location.hash !== '#icon') route(); });

/** Riff Ranch, the farm mini game (src/farm/). Loaded only when someone opens it. A farm belongs to a person, not to the name
    they sign in with: a device without one asks for it first (src/farm/gate.ts). */
async function openFarm(lost?: FarmKey | null) {
  editor?.destroy(); editor = null;
  leaveFarm();
  app.innerHTML = '';
  const there = () => location.hash === '#/farm' && !farm;
  try {
    const [{ FarmGame }, { openGate }] = await Promise.all([import('./farm/farm'), import('./farm/gate')]);
    if (!there()) return; // left again while it was loading
    let key = lost ? null : farmKey();
    if (!key) {
      const gate = openGate(lost);
      leaveGate = gate.close;
      key = await gate.done;
      leaveGate = () => {};
      if (!key) { if (location.hash === '#/farm') location.hash = ''; return; }
      if (!there()) return;
    }
    const game = farm = new FarmGame(key.name);
    game.onExit = () => { location.hash = ''; };
    game.onSignedOut = showLogin;
    game.onLostKey = () => { if (farm !== game) return; const old = farmKey(); setFarmKey(null); void openFarm(old); };
    await game.start();
  } catch { toast('Couldn’t open Riff Ranch. Try again.'); location.hash = ''; }
}
let leaveGate = () => {};

let libQuery = '';

async function showLibrary() {
  leaveFarm();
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
  const search = h('input', { class: 'lib-search', type: 'search', placeholder: 'Search songs…', 'aria-label': 'Search songs', value: libQuery });
  const sort = h('select', { class: 'lib-sort', 'aria-label': 'Sort songs' }, ...SORTS.map((o) => h('option', { value: o.id }, o.label)));
  sort.value = loadSort();
  // only for an empty list; hidden until we know it is one
  const example = h('button', { class: 'lib-example', onclick: () => newSong('example') }, '+ Example song');
  example.hidden = true;
  app.append(h('div', { class: 'library' }, importInput,
    h('header', { class: 'lib-top' },
      logo(),
      h('div', { class: 'spacer' }),
      gamesButton(),
      ...accountControls()),
    DEMO && h('p', { class: 'demo-note' }, 'This is a demo of Tabulous. Play the songs, change them, write your own. Everything stays in this browser, so nobody else sees it.'),
    h('div', { class: 'lib-actions' },
      h('h2', null, 'Songs'),
      h('div', { class: 'spacer' }),
      h('button', { onclick: () => importInput.click(), title: 'Import Guitar Pro or MusicXML files, e.g. the Guitar Pro files Songsterr exports' }, 'Import tab'),
      example,
      h('button', { class: 'primary', onclick: () => newSong('blank') }, '+ New song')),
    h('div', { class: 'lib-searchrow' }, search, sort),
    list,
    deletedLink,
  ));
  let data: { songs: any[]; trash: any[] };
  try { data = await api('/api/songs'); } catch (e) { if ((e as Error).message !== 'auth') list.textContent = 'Could not load songs.'; return; }
  const songs = data.songs;
  const trash = data.trash ?? [];
  songsCache = songs.map((x: any) => x.title);
  // only there when something was deleted, so the menu stays clean and a deleted song can still be brought back
  if (trash.length) deletedLink.append(h('button', { class: 'ghost', onclick: () => openDeleted(trash) }, `Recently deleted (${trash.length})`));
  example.hidden = songs.length > 0;
  let pins = loadPins();
  const render = () => {
    list.innerHTML = '';
    const q = libQuery.trim().toLowerCase();
    const shown = sortSongs<any>(songs, sort.value as SortKey, pins).map((s) => ({ s, hit: q ? matchSong(s, q) : '' })).filter((x) => !q || x.hit);
    if (!songs.length) { list.append(h('div', { class: 'empty' }, h('p', null, 'No songs yet.'), h('button', { class: 'primary', onclick: () => newSong('example') }, 'Start with the example song'))); return; }
    if (!shown.length) { list.append(h('p', { class: 'muted' }, `No song matches "${libQuery.trim()}".`)); return; }
    for (const { s, hit } of shown) list.append(songRow(s, hit === 'title' || hit === 'tuning' ? '' : hit, pins.has(s.id), () => togglePin(s.id)));
  };
  const togglePin = (id: string) => {
    pins = loadPins();
    if (!pins.delete(id)) pins.add(id);
    savePins(pins);
    render();
    // the row was redrawn (and may have moved): keep the focus on its menu button
    list.querySelector<HTMLElement>(`.more-btn[data-id="${id}"]`)?.focus();
  };
  search.addEventListener('input', () => { libQuery = search.value; render(); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') (list.querySelector('a.song-info') as HTMLElement | null)?.click(); });
  sort.addEventListener('change', () => { saveSort(sort.value as SortKey); render(); });
  render();
}

/** The way to Riff Ranch. The dot means crops are ready, worked out from this device's copy of the farm: it never asks the server. */
function gamesButton(): HTMLElement {
  const ready = readyCrops(), label = ready ? `Riff Ranch: ${ready} crop${ready === 1 ? '' : 's'} ready` : 'Riff Ranch';
  const btn = h('button', { type: 'button', class: 'account-btn games-btn', 'aria-label': label, title: label, onclick: () => { location.hash = '#/farm'; } });
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 7h9a5 5 0 0 1 4.9 4l.9 4.3a2.6 2.6 0 0 1-4.6 2.1L15.8 15H8.2l-1.9 2.4a2.6 2.6 0 0 1-4.6-2.1L2.6 11a5 5 0 0 1 4.9-4Z"/><path d="M8.3 9.6v3M6.8 11.1h3"/><circle cx="15" cy="12.3" r=".7" fill="currentColor"/><circle cx="17.2" cy="10" r=".7" fill="currentColor"/></svg>';
  if (ready) btn.append(h('i', { class: 'games-dot' }));
  return btn;
}

/**
 * The header's account button and its menu. The Desktop 2001 and Console themes read `.who` and click
 * `.feedback-btn` and `.signout` even while the menu is closed, so those stay mounted, hidden.
 */
function accountControls(): HTMLElement[] {
  const feedback = h('button', { class: 'feedback-btn', onclick: () => (DEMO ? toast('Bug reports are only in the band’s app. Just tell Joe!') : openFeedback(songsCache)) }, 'Bug / idea');
  const signout = h('button', { class: 'signout', onclick: async () => { if (DEMO) { toast('There’s no sign-in in the demo.'); return; } await fetch('/api/auth/logout', { method: 'POST' }); setToken(null); showLogin(); } }, 'Sign out');
  const hooks = h('div', { class: 'account-hooks' }, h('span', { class: 'who' }, 'Signed in as ' + user), feedback, signout);
  hooks.hidden = true;
  const btn: HTMLElement = h('button', { type: 'button', class: 'account-btn', 'aria-label': 'Menu', title: 'Menu', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => openAccountMenu(btn, () => feedback.click(), () => signout.click()) },
    ([...user.trim()][0] ?? '?').toUpperCase());
  return [hooks, btn];
}

/** Demo only: the demo is public, and the Guitar-TECHS recordings (CC BY) ask for a visible credit */
function openCredits() {
  if (!DEMO) return;
  const a = (href: string, t: string) => h('a', { href, target: '_blank', rel: 'noopener', style: 'color:inherit' }, t);
  modal('Sound credits', h('div', { class: 'lib-panel' },
    h('p', null, 'Guitar: ', a('https://doi.org/10.5281/zenodo.14963133', 'Guitar-TECHS'), ' by Hegel Emmanuel Pedroza Villalobos, Termeh Taheri, Wallace Abreu, Ryan Corey and Iran R. Roman, ',
      a('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'), ', edited for this app. Also FreePats FSBS and Karoryfer Lecolds (CC0).'),
    h('p', null, 'Bass, drums and other instruments: Karoryfer Lecolds (CC0) and GeneralUser GS by S. Christian Collins.'),
    h('p', null, 'Tab drawing: alphaTab. Music font: Bravura (SIL OFL).')), [{ label: 'Close', onClick: () => true }]);
}

/** Demo only: back to the two demo songs */
async function startOver() {
  if (!DEMO) return;
  if (!(await confirmBox('Start over?', 'Your songs in this browser will be erased and the two demo songs put back.', 'Start over'))) return;
  await (await import('./demo/server')).resetDemo();
  void showLibrary();
}

function openAccountMenu(anchor: HTMLElement, onFeedback: () => void, onSignOut: () => void) {
  const back = h('div', { class: 'row-menu-back', onclick: () => close() });
  const menu = h('div', { class: 'theme-menu account-menu', role: 'menu', 'aria-label': 'Menu' });
  const close = () => {
    back.remove(); menu.remove();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('hashchange', close);
    anchor.setAttribute('aria-expanded', 'false');
    anchor.focus();
  };
  const items = () => [...menu.querySelectorAll<HTMLButtonElement>('button')];
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    const d = e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey) ? 1 : e.key === 'ArrowUp' || e.key === 'Tab' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const all = items(), i = all.indexOf(document.activeElement as HTMLButtonElement);
    all[(i + d + all.length) % all.length]?.focus();
  };
  const item = (label: string, onClick: () => void, cls = '') => h('button', { type: 'button', role: 'menuitem', class: 'theme-item ' + cls, onclick: onClick }, label);
  const showThemes = () => {
    menu.replaceChildren(item('Back', () => { showMain(); items()[0].focus(); }, 'menu-back'), themeList(() => close()));
    menu.querySelector<HTMLElement>('.theme-item.on')?.focus();
  };
  const showMain = () => {
    const theme = item('Theme', showThemes, 'menu-theme');
    theme.append(h('span', { class: 'menu-value' }, currentTheme().label), icon('next'));
    menu.replaceChildren(
      h('div', { class: 'menu-user' }, ...(DEMO ? ['Saved in this browser'] : ['Signed in as ', h('b', null, user)])),
      theme,
      item('App icon', () => { close(); openIconPicker(); }),
      ...(DEMO ? [item('Sound credits', () => { close(); openCredits(); }), item('Start over', () => { close(); void startOver(); })] : [
        item('Bug / idea', () => { close(); onFeedback(); }),
        item('Sign out', () => { close(); onSignOut(); })]),
      h('div', { class: 'app-version' }, 'Tabulous ' + VERSION));
  };
  showMain();
  document.body.append(back, menu);
  const r = anchor.getBoundingClientRect(), width = menu.offsetWidth;
  menu.style.top = Math.round(r.bottom + 6) + 'px';
  menu.style.left = Math.round(Math.max(8, Math.min(window.innerWidth - width - 8, r.right - width))) + 'px';
  anchor.setAttribute('aria-expanded', 'true');
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('hashchange', close);
  items()[0].focus();
}

/** ⋯ on a song row: rename, duplicate, move to Trash */
function moreButton(s: any, pinned: boolean, onPin: () => void) {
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
  const btn: HTMLElement = h('button', { class: 'mini more-btn', 'data-id': s.id, title: 'More', 'aria-label': `More for ${s.title}`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => popupMenu(btn, [
    { label: pinned ? 'Unpin' : 'Pin', onClick: onPin },
    { label: 'Rename', onClick: () => void rename() },
    { label: 'Duplicate', onClick: () => void duplicate() },
    { label: 'Delete', danger: true, onClick: () => void trash() },
  ]) }, '⋯');
  return btn;
}

function songRow(s: any, hit: string, pinned: boolean, onPin: () => void) {
  const tune = tuneLabel(s);
  // the title is a real link, so Tab reaches it and Enter opens the song; the whole row stays clickable
  const row: HTMLElement = h('div', { class: 'song', role: 'listitem', onclick: () => { location.hash = `#/song/${s.id}`; } },
    h('a', { class: 'song-info', href: `#/song/${s.id}`, onclick: (e: Event) => { e.stopPropagation(); } }, h('b', null, pinned ? h('span', { class: 'ic ic-pin pin-mark', role: 'img', 'aria-label': 'Pinned:' }) : null, s.title),
      tune ? h('small', { class: 'song-tune' }, tune) : null,
      h('small', null, `Edited ${timeAgo(s.updated)}${s.by ? ' · ' + s.by : ''}`), hit ? h('small', { class: 'song-hit' }, hit) : null),
    h('div', { class: 'song-actions', onclick: (e: Event) => e.stopPropagation() },
      moreButton(s, pinned, onPin)),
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
  const body = h('div', { class: 'lib-panel' }, h('p', { class: 'hint' }, DEMO ? 'Deleted songs stay here until you restore them or delete them forever.' : 'Deleted songs stay here until someone restores them or deletes them forever.'));
  const close = modal('Recently deleted', body, [{ label: 'Close', onClick: () => true }]);
  for (const s of trash) {
    body.append(h('div', { class: 'trash-row' },
      h('div', { class: 'song-info' }, h('b', null, s.title), h('small', null, `Deleted ${timeAgo(s.deleted.at)} by ${s.deleted.by}`)),
      h('div', { class: 'song-actions' },
        h('button', { class: 'primary', 'aria-label': `Restore ${s.title}`, onclick: async () => { if (await restoreSong(s)) close(); } }, 'Restore'),
        h('button', { class: 'danger', 'aria-label': `Delete ${s.title} forever`, onclick: async () => {
          if (!(await confirmBox('Delete forever?', `"${s.title}" and all its versions will be erased${DEMO ? '' : ' for the whole band'}. This can't be undone.`, 'Delete forever'))) return;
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

async function openSong(id: string) {
  leaveFarm();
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

initIconPicker();
void boot();
