// The way in to Riff Ranch: start a farm with a PIN, or open yours on a new device. After that the device remembers.
import './farm.css';
import { h, toast } from '../ui';
import { FarmKey, farmCall, farmPost, setFarmKey } from './key';

export function pinInput(label: string) {
  const i = h('input', { type: 'text', inputmode: 'numeric', maxlength: '4', autocomplete: 'off', class: 'fr-pin', 'aria-label': label, placeholder: '••••' });
  i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, '').slice(0, 4); });
  return i;
}

/** Shows the gate until someone is in (their key) or goes back (null). `lost`: this device had a farm whose key no longer works. */
export function openGate(lost?: FarmKey | null): { done: Promise<FarmKey | null>; close: () => void } {
  let finish: (k: FarmKey | null) => void = () => {};
  const done = new Promise<FarmKey | null>((r) => { finish = r; });
  const panel = h('div', { class: 'fr-gate-in', role: 'dialog', 'aria-label': 'Riff Ranch' });
  const root = h('div', { class: 'farm fr-gate' }, panel);
  const close = () => { root.remove(); document.body.classList.remove('farm-open'); };
  const leave = (k: FarmKey | null) => { if (k) setFarmKey(k); close(); finish(k); };
  document.body.append(root); document.body.classList.add('farm-open');
  let farms: { id: string; name: string; level: number }[] = [], signedIn = '';
  const btn = (label: string, onclick: () => void, cls = '') => h('button', { type: 'button', class: 'fr-btn ' + cls, onclick }, label);
  const error = h('p', { class: 'fr-err', role: 'alert' });
  const show = (title: string, ...kids: (Node | null)[]) => { error.textContent = ''; panel.replaceChildren(h('h2', null, title), ...kids.filter((k): k is Node => !!k), error); };
  let busy = false;
  const send = async (body: unknown) => {
    if (busy) return;
    busy = true;
    try {
      const { status, body: b } = await farmPost(body);
      if (status === 200) leave({ id: b.id, key: b.key, name: b.name });
      else error.textContent = b.error ?? 'That didn’t work. Try again.';
    } catch { error.textContent = 'Can’t reach the server. Try again in a moment.'; }
    busy = false;
  };

  const start = () => {
    const free = !farms.some((f) => f.name.toLowerCase() === signedIn.toLowerCase());
    const name = h('input', { type: 'text', maxlength: '24', autocomplete: 'off', value: free ? signedIn : '', 'aria-label': 'Farm name' }), a = pinInput('Farm PIN'), b = pinInput('The same PIN again');
    const go = () => { if (a.value !== b.value) { error.textContent = 'The two PINs are different'; return; } void send({ create: { name: name.value, pin: a.value } }); };
    const form = h('form', null, h('label', null, 'Farm name, shown to your bandmates', name), h('label', null, 'Pick a 4-number farm PIN', a), h('label', null, 'The same PIN again', b),
      h('small', null, 'This device remembers your farm. You need the PIN on a new phone or computer, or if this browser’s data is cleared.'),
      h('div', { class: 'fr-gate-btns' }, btn('Back', first), h('button', { type: 'submit', class: 'fr-btn go' }, 'Start my farm')));
    form.addEventListener('submit', (e) => { e.preventDefault(); go(); });
    show('Start your farm', form);
    (free && signedIn ? a : name).focus();
  };
  const unlock = (f: { id: string; name: string }) => {
    const pin = pinInput('Farm PIN');
    const form = h('form', null, h('label', null, `The PIN for ${f.name}`, pin), h('small', null, 'Forgot it? Change it on a device that still has the farm open, or ask the farm keeper for a new one.'),
      h('div', { class: 'fr-gate-btns' }, btn('Back', first), h('button', { type: 'submit', class: 'fr-btn go' }, 'Open my farm')));
    form.addEventListener('submit', (e) => { e.preventDefault(); void send({ open: { id: f.id, pin: pin.value } }); });
    show('Welcome back', form); pin.focus();
  };
  const first = () => {
    if (!farms.length) { start(); panel.querySelector('.fr-gate-btns .fr-btn')?.replaceWith(btn('Not now', () => leave(null))); return; }
    show('Riff Ranch', h('p', null, 'Is one of these yours? Open it with your PIN.'),
      h('div', { class: 'fr-friends' }, ...farms.map((f) => h('button', { type: 'button', class: 'fr-friend fr-pickfarm', onclick: () => unlock(f) }, h('span', null, h('b', null, f.name), h('small', null, `Level ${f.level}`)), h('i', null, 'Mine')))),
      h('div', { class: 'fr-gate-btns' }, btn('Not now', () => leave(null)), btn('Start a new farm', start, 'go')));
  };
  const load = async () => {
    show('Riff Ranch', h('p', null, 'One moment…'));
    try {
      const { status, body } = await farmCall('?list=1');
      if (status !== 200) throw new Error(String(status));
      farms = body.farms ?? []; signedIn = body.name ?? '';
      const mine = lost && farms.find((f) => f.id === lost.id);
      if (mine) { unlock(mine); toast('Your farm’s PIN was changed. Enter the new one to carry on.', 5000); } else first();
    } catch {
      show('Riff Ranch', h('p', null, 'Can’t reach the server. Your farm is safe there.'), h('div', { class: 'fr-gate-btns' }, btn('Back', () => leave(null)), btn('Try again', () => void load(), 'go')));
    }
  };
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') leave(null); });
  void load();
  return { done, close: () => leave(null) };
}
