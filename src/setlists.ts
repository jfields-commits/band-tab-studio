// Setlists: named, ordered lists of songs for a gig or rehearsal (stored by /api/setlists).
import { h, toast, modal, confirmBox } from './ui';

interface Setlist { id: string; name: string; date: string; note: string; songs: string[]; updated: number; by: string }
interface Song { id: string; title: string; index?: { bars?: number; tempo?: number } }
type Api = (path: string, init?: RequestInit) => Promise<any>;

/** Remember the setlist a song was opened from, so the editor can offer "Next song" */
export function setPlaying(sl: Setlist | null) {
  try { if (sl) sessionStorage.setItem('bts-setlist', JSON.stringify({ id: sl.id, name: sl.name, songs: sl.songs })); else sessionStorage.removeItem('bts-setlist'); } catch { /* ignore */ }
}
export function playing(): { id: string; name: string; songs: string[] } | null {
  try { return JSON.parse(sessionStorage.getItem('bts-setlist') || 'null'); } catch { return null; }
}

export function renderSetlists(panel: HTMLElement, songs: Song[], o: { api: Api; open: (id: string) => void }) {
  const byId = new Map(songs.map((s) => [s.id, s]));
  const load = async () => {
    panel.innerHTML = '';
    panel.append(h('div', { class: 'sl-head' },
      h('p', { class: 'hint' }, 'Put songs in order for a gig or rehearsal. Open a song from a setlist and the editor offers the next one.'),
      h('button', { class: 'primary', onclick: () => edit(null) }, '+ New setlist')));
    let lists: Setlist[] = [];
    try { lists = (await o.api('/api/setlists')).setlists; } catch { panel.append(h('p', { class: 'muted' }, 'Could not load setlists.')); return; }
    if (!lists.length) { panel.append(h('p', { class: 'muted' }, 'No setlists yet.')); return; }
    for (const sl of lists) {
      const missing = sl.songs.filter((id) => !byId.has(id)).length;
      panel.append(h('div', { class: 'sl-card' },
        h('button', { class: 'sl-open', onclick: () => view(sl), 'aria-label': `Open setlist ${sl.name}` },
          h('b', null, sl.name),
          h('small', null, [sl.date && fmtDate(sl.date), `${sl.songs.length - missing} song${sl.songs.length - missing === 1 ? '' : 's'}`, missing ? `${missing} in the Trash` : '', `by ${sl.by}`].filter(Boolean).join(' · '))),
        h('div', { class: 'song-actions' },
          h('button', { class: 'mini', title: 'Edit', 'aria-label': `Edit setlist ${sl.name}`, onclick: () => edit(sl) }, '✎'),
          h('button', { class: 'mini danger', title: 'Delete setlist', 'aria-label': `Delete setlist ${sl.name}`, onclick: async () => {
            if (!(await confirmBox('Delete setlist?', `"${sl.name}" will be removed for the band. The songs themselves stay.`, 'Delete setlist'))) return;
            await o.api('/api/setlists?id=' + sl.id, { method: 'DELETE' }); void load();
          } }, '🗑'))));
    }
  };

  const view = (sl: Setlist) => {
    panel.innerHTML = '';
    const items = sl.songs.map((id) => byId.get(id)).filter(Boolean) as Song[];
    panel.append(h('div', { class: 'sl-head' },
      h('button', { onclick: () => void load() }, '← All setlists'),
      h('div', null, h('h3', { class: 'sl-title' }, sl.name), h('small', { class: 'muted' }, [sl.date && fmtDate(sl.date), sl.note].filter(Boolean).join(' · '))),
      h('div', { class: 'spacer' }),
      h('button', { onclick: () => edit(sl) }, '✎ Edit'),
      h('button', { onclick: () => print(sl, items) }, '🖨 Print'),
      items.length ? h('button', { class: 'primary', onclick: () => { setPlaying(sl); o.open(items[0].id); } }, '▶ Start from song 1') : null));
    const ol = h('ol', { class: 'sl-songs' });
    items.forEach((s) => ol.append(h('li', null,
      h('a', { href: `#/song/${s.id}`, onclick: () => setPlaying(sl) }, s.title),
      s.index?.tempo ? h('small', { class: 'muted' }, ` · ${s.index.tempo} BPM`) : null)));
    panel.append(items.length ? ol : h('p', { class: 'muted' }, 'No songs in this setlist yet. Edit it to add some.'));
  };

  const edit = (sl: Setlist | null) => {
    const name = h('input', { value: sl?.name ?? '', placeholder: 'Like "Friday at the Copper Room"', maxlength: '80' });
    const date = h('input', { type: 'date', value: sl?.date ?? '' });
    const note = h('input', { value: sl?.note ?? '', placeholder: 'Optional: venue, set length, who brings the PA…', maxlength: '300' });
    const order: string[] = (sl?.songs ?? []).filter((id) => byId.has(id));
    const rows = h('ol', { class: 'sl-edit' });
    const add = h('select', { 'aria-label': 'Add a song' });
    const draw = () => {
      rows.innerHTML = '';
      order.forEach((id, i) => {
        const s = byId.get(id)!;
        const move = (d: number) => { const j = i + d; if (j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; draw(); (rows.children[j]?.querySelector(d < 0 ? '.up' : '.down') as HTMLElement | null)?.focus(); };
        rows.append(h('li', null, h('span', null, s.title),
          h('button', { class: 'mini up', 'aria-label': `Move ${s.title} up`, disabled: i === 0, onclick: () => move(-1) }, '↑'),
          h('button', { class: 'mini down', 'aria-label': `Move ${s.title} down`, disabled: i === order.length - 1, onclick: () => move(1) }, '↓'),
          h('button', { class: 'mini', 'aria-label': `Remove ${s.title}`, onclick: () => { order.splice(i, 1); draw(); } }, '✕')));
      });
      add.innerHTML = '';
      add.append(h('option', { value: '' }, order.length ? '+ Add another song…' : '+ Add a song…'), ...songs.filter((s) => !order.includes(s.id)).map((s) => h('option', { value: s.id }, s.title)));
    };
    add.addEventListener('change', () => { if (add.value) { order.push(add.value); draw(); add.focus(); } });
    draw();
    modal(sl ? 'Edit setlist' : 'New setlist', h('div', { class: 'form sl-form' },
      h('label', null, 'Name', name), h('label', null, 'Date', date), h('label', null, 'Note', note),
      h('div', { class: 'section-label' }, 'Songs, in order'), rows, add), [
      { label: 'Cancel', onClick: () => {} },
      { label: 'Save', primary: true, onClick: async () => {
        const body = { id: sl?.id, name: name.value.trim() || 'Setlist', date: date.value, note: note.value.trim(), songs: order };
        try {
          const saved = await o.api('/api/setlists', { method: sl ? 'PUT' : 'POST', body: JSON.stringify(body) });
          toast('Setlist saved');
          view(saved);
        } catch { toast("Couldn't save the setlist"); return false; }
      } },
    ]);
  };

  void load();
}

function fmtDate(d: string) {
  const t = new Date(d + 'T12:00:00');
  return isNaN(+t) ? d : t.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

/** A plain printable page: big numbered titles for the stage floor */
function print(sl: Setlist, items: Song[]) {
  const w = window.open('', '_blank');
  if (!w) { toast('Allow pop-ups to print the setlist'); return; }
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(sl.name)}</title><style>body{font:28px/1.5 system-ui,sans-serif;margin:40px}h1{font-size:34px;margin:0}p{color:#555;font-size:18px;margin:4px 0 24px}li{margin:6px 0}small{color:#777;font-size:18px}</style>
<h1>${esc(sl.name)}</h1><p>${esc([sl.date && fmtDate(sl.date), sl.note].filter(Boolean).join(' · '))}</p><ol>${items.map((s) => `<li>${esc(s.title)}${s.index?.tempo ? ` <small>${s.index.tempo} BPM</small>` : ''}</li>`).join('')}</ol>`);
  w.document.close();
  w.focus();
  w.print();
}
