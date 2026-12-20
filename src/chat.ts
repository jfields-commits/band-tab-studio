// Band chat on the main menu: notes like "re-did the bridge, check bar 40", with a song link and reactions.
import { h, toast } from './ui';
import { colorFor } from './sync';

interface Msg { id: string; by: string; at: number; text: string; song?: string; songTitle?: string }
type Api = (path: string, init?: RequestInit) => Promise<any>;
const EMOJI = ['👍', '🔥', '🤘', '❤️', '😂', '👀', '🤔'];
const SEEN = 'bts-chat-seen';

const seen = () => { try { return Number(localStorage.getItem(SEEN) || 0); } catch { return 0; } };
const markSeen = (t: number) => { try { localStorage.setItem(SEEN, String(t)); } catch { /* ignore */ } };

/** New messages from others since this device last looked */
export async function unreadChat(api: Api, me: string): Promise<number> {
  try { const d = await api('/api/chat?since=' + seen()); return (d.messages as Msg[]).filter((m) => m.by !== me && m.at > seen()).length; } catch { return 0; }
}

let timer = 0;
/** Stop polling (call when leaving the chat view) */
export function stopChat() { clearTimeout(timer); timer = 0; }

export function renderChat(panel: HTMLElement, o: { api: Api; me: string; songs: { id: string; title: string }[]; open: (id: string) => void }) {
  stopChat();
  const msgs = new Map<string, Msg>();
  let reactions: Record<string, Record<string, string[]>> = {};
  let last = 0;
  let fullAt = 0;
  const list = h('div', { class: 'chat-list', role: 'log', 'aria-live': 'polite', 'aria-label': 'Band chat' });
  const text = h('textarea', { rows: '2', placeholder: 'Message the band… (Enter sends)', 'aria-label': 'Message', maxlength: '2000' });
  const song = h('select', { 'aria-label': 'Link a song' }, h('option', { value: '' }, '🎵 Link a song (optional)'), ...o.songs.map((s) => h('option', { value: s.id }, s.title)));
  const send = async () => {
    const t = text.value.trim();
    if (!t) return;
    const s = o.songs.find((x) => x.id === song.value);
    text.disabled = true;
    try {
      const m = await o.api('/api/chat', { method: 'POST', body: JSON.stringify({ text: t, song: s?.id, songTitle: s?.title }) });
      msgs.set(m.id, m); text.value = ''; song.value = ''; draw(true);
    } catch { toast("Couldn't send. Try again."); }
    finally { text.disabled = false; text.focus(); }
  };
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } });
  panel.innerHTML = '';
  panel.append(h('div', { class: 'chat' }, list, h('div', { class: 'chat-compose' }, text, h('div', { class: 'row' }, song, h('div', { class: 'spacer' }), h('button', { class: 'primary', onclick: send }, 'Send')))));

  const draw = (toBottom = false) => {
    if (!panel.isConnected) return;
    const near = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    list.innerHTML = '';
    const all = [...msgs.values()].sort((a, b) => a.at - b.at);
    if (!all.length) list.append(h('p', { class: 'muted chat-empty' }, 'No messages yet. Say hi, or tell everyone what you changed.'));
    let day = '';
    for (const m of all) {
      const d = new Date(m.at).toDateString();
      if (d !== day) { day = d; list.append(h('div', { class: 'chat-day' }, new Date(m.at).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }))); }
      const r = reactions[m.id] ?? {};
      list.append(h('div', { class: 'chat-msg' + (m.by === o.me ? ' mine' : ''), style: { borderLeftColor: colorFor(m.by) } },
        h('div', { class: 'chat-head' }, h('b', null, m.by), h('small', { class: 'muted' }, new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))),
        h('div', { class: 'chat-text' }, m.text),
        m.song ? h('a', { class: 'chat-song', href: `#/song/${m.song}`, onclick: (e: Event) => { e.preventDefault(); o.open(m.song!); } }, `🎵 ${m.songTitle || 'Open song'}`) : null,
        h('div', { class: 'cm-reacts' },
          ...EMOJI.filter((e) => r[e]?.length).map((e) => react(m, e, r[e])),
          addReact(m, r),
          m.by === o.me ? h('button', { class: 'mini ghost', 'aria-label': 'Delete my message', onclick: async () => { try { await o.api('/api/chat?id=' + m.id, { method: 'DELETE' }); msgs.delete(m.id); draw(); } catch { toast("Couldn't delete"); } } }, 'Delete') : null)));
    }
    if (toBottom || near) list.scrollTop = list.scrollHeight;
  };
  const react = (m: Msg, e: string, names: string[] = []) => h('button', {
    class: 'cm-react' + (names.includes(o.me) ? ' on' : ''), title: names.join(', ') || 'React', 'aria-pressed': String(names.includes(o.me)),
    onclick: async () => {
      const cur = ((reactions[m.id] ??= {})[e] ??= []);
      const i = cur.indexOf(o.me); if (i >= 0) cur.splice(i, 1); else cur.push(o.me);
      draw();
      try { await o.api('/api/chat', { method: 'PUT', body: JSON.stringify({ id: m.id, emoji: e }) }); } catch { toast("Couldn't react"); }
    },
  }, e, names.length ? h('span', null, String(names.length)) : null);
  const addReact = (m: Msg, r: Record<string, string[]>) => {
    const b = h('button', { class: 'cm-react cm-add', 'aria-label': 'Add a reaction' }, '☺+');
    b.addEventListener('click', () => { const pick = h('span', { class: 'cm-pick' }, ...EMOJI.filter((e) => !r[e]?.length).map((e) => react(m, e))); b.replaceWith(pick); });
    return b;
  };

  const poll = async () => {
    if (!panel.isConnected) { stopChat(); return; }
    try {
      const full = Date.now() - fullAt > 30_000;
      const d = await o.api('/api/chat' + (full || !last ? '' : '?since=' + last));
      if (full) { msgs.clear(); fullAt = Date.now(); }
      for (const m of d.messages as Msg[]) msgs.set(m.id, m);
      reactions = d.reactions ?? {};
      const newest = Math.max(last, ...[...msgs.values()].map((m) => m.at));
      const first = !last;
      last = newest;
      markSeen(Date.now());
      // don't redraw while someone is picking an emoji
      if (!list.querySelector('.cm-pick')) draw(first);
    } catch { /* try again next time */ }
    timer = window.setTimeout(poll, document.hidden ? 15_000 : 4000);
  };
  void poll();
  setTimeout(() => text.focus(), 50);
}
