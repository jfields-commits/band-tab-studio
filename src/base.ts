// Where the app is served from: '/' on Netlify, '/band-tab-studio/' for the friends-and-family demo (GitHub Pages).
export const BASE: string = import.meta.env.BASE_URL || '/';
/** BASE without the slash at the end ('' on Netlify) */
export const ROOT = BASE.replace(/\/$/, '');
/** The separate demo build (npm run build:demo, src/demo/). Always false in the band's app. */
export const DEMO: boolean = import.meta.env.VITE_DEMO === '1';
/** A file from public/ by its absolute path, wherever the app is served from */
export const asset = (path: string) => BASE + path.replace(/^\//, '');
/** The version from package.json, e.g. "v1.0.0" */
export const VERSION = 'v' + (import.meta.env.VITE_VERSION ?? '');
