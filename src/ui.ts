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

/** Whether the element with focus got it from a mouse or touch (true) or from the keyboard (false) */
let lastInput: 'pointer' | 'key' = 'pointer';
let focusFromPointer = true;
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);
  window.addEventListener('keydown', (e) => { if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) lastInput = 'key'; }, true);
  document.addEventListener('focusin', () => { focusFromPointer = lastInput === 'pointer'; }, true);
}
export const focusedByPointer = () => focusFromPointer;

/** Polite screen-reader announcement area, shared by toasts and status messages */
function toastWrap(): HTMLElement {
  let wrap = $('#toasts');
  if (!wrap) { wrap = h('div', { id: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.append(wrap); }
  return wrap;
}

/** A small menu under a button. Closes on a choice, Escape or a tap outside (which does nothing else). */
export function popupMenu(anchor: HTMLElement, items: { label: string; danger?: boolean; onClick: () => void }[]) {
  const close = (refocus: boolean) => {
    back.remove(); menu.remove();
    document.removeEventListener('keydown', onKey, true);
    anchor.setAttribute('aria-expanded', 'false');
    if (refocus) anchor.focus();
  };
  const back = h('div', { class: 'row-menu-back', onclick: (e: Event) => { e.stopPropagation(); close(true); } });
  const btns = items.map((it) => h('button', { type: 'button', role: 'menuitem', class: 'theme-item' + (it.danger ? ' danger' : ''), onclick: () => { close(true); it.onClick(); } }, it.label));
  const menu = h('div', { class: 'theme-menu row-menu', role: 'menu' }, ...btns);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); close(true); return; }
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    btns[(i + d + btns.length) % btns.length].focus();
  };
  document.body.append(back, menu);
  const r = anchor.getBoundingClientRect(), m = menu.getBoundingClientRect();
  menu.style.left = Math.round(Math.max(8, Math.min(window.innerWidth - m.width - 8, r.right - m.width))) + 'px';
  menu.style.top = Math.round(r.bottom + 4 + m.height > window.innerHeight - 8 ? Math.max(8, r.top - m.height - 4) : r.bottom + 4) + 'px';
  anchor.setAttribute('aria-expanded', 'true');
  document.addEventListener('keydown', onKey, true);
  btns[0]?.focus();
}

export function toast(msg: string, ms = 2600, action?: { label: string; onClick: () => void }) {
  const wrap = toastWrap();
  const t = h('div', { class: 'toast' }, msg);
  if (action) t.append(h('button', { class: 'toast-action', onclick: () => { t.remove(); action.onClick(); } }, action.label));
  wrap.append(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

type ModalAction = { label: string; primary?: boolean; danger?: boolean; onClick: () => void | boolean | Promise<void | boolean> };
const openModals: HTMLElement[] = [];
let modalSeq = 0;

/**
 * A dialog. Escape and a click on the backdrop count as Cancel: they run `onCancel`, or else the action
 * labelled "Cancel". Focus moves into the dialog, Tab stays inside it, and focus goes back to whatever had it
 * (usually the button that opened it) when it closes.
 */
export function modal(title: string, body: Node, actions: ModalAction[], opts: { onCancel?: () => void } = {}) {
  const opener = document.activeElement as HTMLElement | null;
  const id = 'modal-title-' + ++modalSeq;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove();
    document.removeEventListener('keydown', onKey, true);
    const i = openModals.indexOf(back);
    if (i >= 0) openModals.splice(i, 1);
    // after the key or click that closed the dialog has finished, so it can't also press the opener
    if (opener && typeof opener.focus === 'function') setTimeout(() => { if (opener.isConnected && (!document.activeElement || document.activeElement === document.body)) { try { opener.focus({ preventScroll: true }); } catch { /* ignore */ } } }, 0);
  };
  const cancelAction = actions.find((a) => !a.primary && !a.danger && /^cancel$/i.test(a.label));
  const cancel = () => {
    if (closed) return;
    if (opts.onCancel) opts.onCancel(); else if (cancelAction) void cancelAction.onClick();
    close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (openModals[openModals.length - 1] !== back) return; // only the dialog on top
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); return; }
    if (e.key === 'Tab') {
      const f = [...box.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter((x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    }
  };
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id },
    h('h3', { id }, title),
    body,
    h('div', { class: 'modal-actions' }, ...actions.map((a) => h('button', {
      class: a.primary ? 'primary' : a.danger ? 'danger' : '',
      onclick: async () => { const r = await a.onClick(); if (r !== false) close(); },
    }, a.label))));
  const back = h('div', { class: 'modal-back', onmousedown: (e: Event) => { if (e.target === back) cancel(); } }, box);
  document.body.append(back);
  openModals.push(back);
  document.addEventListener('keydown', onKey, true);
  // start in the first field; with no field, on the main button, but never on a destructive one
  const btns = [...back.querySelectorAll<HTMLButtonElement>('.modal-actions button')];
  const first = (back.querySelector('input, select, textarea') as HTMLElement | null)
    ?? btns.find((x) => x.classList.contains('primary'))
    ?? btns.find((x) => !x.classList.contains('danger'))
    ?? back.querySelector('button');
  setTimeout(() => { if (!closed) first?.focus(); }, 30);
  return close;
}

export function promptText(title: string, value = '', label = ''): Promise<string | null> {
  return new Promise((res) => {
    const input = h('input', { value, placeholder: label, 'aria-label': label || title });
    let done = false;
    const finish = (v: string | null) => { if (done) return; done = true; res(v); };
    const close = modal(title, h('div', null, input), [
      { label: 'Cancel', onClick: () => finish(null) },
      { label: 'OK', primary: true, onClick: () => finish(input.value) },
    ], { onCancel: () => finish(null) });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(input.value); close(); } });
  });
}

export function confirmBox(title: string, text: string, okLabel = 'Delete'): Promise<boolean> {
  return new Promise((res) => {
    modal(title, h('p', null, text), [
      { label: 'Cancel', onClick: () => res(false) },
      { label: okLabel, danger: true, onClick: () => res(true) },
    ], { onCancel: () => res(false) });
  });
}
