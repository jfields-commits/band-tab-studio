// Icons and the logo. The shapes are CSS masks (icons.css), so every theme can draw its own without any code.
import { h } from './ui';
import './icons.css';

export type IconName = 'play' | 'pause' | 'stop' | 'gear' | 'undo' | 'redo' | 'edit' | 'loop' | 'menu' | 'pin' | 'next';
export const icon = (name: IconName) => h('span', { class: `ic ic-${name}`, 'aria-hidden': 'true' });
export const logo = () => h('div', { class: 'logo' }, h('span', { class: 'logo-mark', 'aria-hidden': 'true' }), h('span', { class: 'logo-text' }, 'Tabulous'));
