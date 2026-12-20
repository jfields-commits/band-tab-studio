// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from 'vitest';
import { confirmBox, promptText } from '../src/ui';

const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

function opener() {
  const b = document.createElement('button');
  b.textContent = 'Delete song';
  document.body.append(b);
  b.focus();
  return b;
}

describe('dialogs (#11)', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('confirmBox resolves false on Escape and puts focus back on the opener', async () => {
    const b = opener();
    const p = confirmBox('Delete song?', 'Gone for good', 'Delete');
    await tick();
    expect(document.querySelector('.modal-back')).not.toBeNull();
    expect(document.activeElement?.textContent).toBe('Cancel'); // never starts on the destructive button
    esc();
    expect(await p).toBe(false);
    expect(document.querySelector('.modal-back')).toBeNull();
    await tick(5);
    expect(document.activeElement).toBe(b);
  });

  it('confirmBox resolves false on a backdrop click', async () => {
    const b = opener();
    const p = confirmBox('Delete song?', 'Gone for good');
    await tick();
    const back = document.querySelector('.modal-back')!;
    back.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(await p).toBe(false);
    expect(document.querySelector('.modal-back')).toBeNull();
    await tick(5);
    expect(document.activeElement).toBe(b);
  });

  it('Enter in a prompt does not press the button that opened it', async () => {
    const b = opener();
    let presses = 0;
    b.addEventListener('click', () => presses++);
    const p = promptText('New song', '');
    await tick();
    const input = document.querySelector('.modal input') as HTMLInputElement;
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    input.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(await p).toBe('');
    await tick(5);
    expect(presses).toBe(0);
    expect(document.activeElement).toBe(b);
  });

  it('a click inside the dialog does not cancel it', async () => {
    const p = confirmBox('Delete song?', 'Gone for good');
    await tick();
    document.querySelector('.modal p')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(document.querySelector('.modal-back')).not.toBeNull();
    (document.querySelector('.modal .danger') as HTMLButtonElement).click();
    expect(await p).toBe(true);
  });

  it('promptText resolves null on Escape and the typed text on Enter', async () => {
    const p1 = promptText('Rename song', 'Riff A');
    await tick();
    esc();
    expect(await p1).toBeNull();
    const p2 = promptText('Rename song', 'Riff A');
    await tick();
    const input = document.querySelector('.modal input') as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    input.value = 'Riff B';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(await p2).toBe('Riff B');
    expect(document.querySelector('.modal-back')).toBeNull();
  });

  it('Escape only closes the dialog on top', async () => {
    const outer = confirmBox('Outer', 'first');
    await tick();
    const inner = confirmBox('Inner', 'second');
    await tick();
    esc();
    expect(await inner).toBe(false);
    expect(document.querySelectorAll('.modal-back').length).toBe(1);
    esc();
    expect(await outer).toBe(false);
  });

  it('dialogs are labelled for screen readers', async () => {
    void confirmBox('Delete song?', 'Gone for good');
    await tick();
    const d = document.querySelector('[role=dialog]')!;
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(d.getAttribute('aria-labelledby')!)?.textContent).toBe('Delete song?');
    esc();
  });
});
