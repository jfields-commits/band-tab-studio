// Tiny DOM helpers
type Attrs = Record<string, any> | null;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  for (const k of kids) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : document.createTextNode(k));
  return el;
}
export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T | null;

export function toast(msg: string, ms = 2600) {
  let wrap = $('#toasts');
  if (!wrap) { wrap = h('div', { id: 'toasts' }); document.body.append(wrap); }
  const t = h('div', { class: 'toast' }, msg);
  wrap.append(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

export function modal(title: string, body: Node, actions: { label: string; primary?: boolean; danger?: boolean; onClick: () => void | boolean | Promise<void | boolean> }[]) {
  const close = () => back.remove();
  const back = h('div', { class: 'modal-back', onmousedown: (e: Event) => { if (e.target === back) close(); } },
    h('div', { class: 'modal' },
      h('h3', null, title),
      body,
      h('div', { class: 'modal-actions' }, ...actions.map((a) => h('button', {
        class: a.primary ? 'primary' : a.danger ? 'danger' : '',
        onclick: async () => { const r = await a.onClick(); if (r !== false) close(); },
      }, a.label))),
    ));
  document.body.append(back);
  const first = back.querySelector('input, select, textarea') as HTMLElement | null;
  setTimeout(() => first?.focus(), 30);
  return close;
}

export function promptText(title: string, value = '', label = ''): Promise<string | null> {
  return new Promise((res) => {
    const input = h('input', { value, placeholder: label });
    let done = false;
    const close = modal(title, h('div', null, input), [
      { label: 'Cancel', onClick: () => { done = true; res(null); } },
      { label: 'OK', primary: true, onClick: () => { done = true; res(input.value); } },
    ]);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { done = true; res(input.value); close(); } if (e.key === 'Escape') { done = true; res(null); close(); } });
    void done;
  });
}

export function confirmBox(title: string, text: string, okLabel = 'Delete'): Promise<boolean> {
  return new Promise((res) => {
    modal(title, h('p', null, text), [
      { label: 'Cancel', onClick: () => res(false) },
      { label: okLabel, danger: true, onClick: () => res(true) },
    ]);
  });
}
