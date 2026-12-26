// Which files the import button offers. Kept apart from importers.ts so the main menu doesn't load alphaTab.
const IMPORT_ACCEPT = '.gp,.gpx,.gp5,.gp4,.gp3,.musicxml,.xml,.mxl';

/** iPhones and iPads don't know the Guitar Pro file types and grey those files out in the picker,
 *  so there the picker shows every file (importFile gives a clear message for a wrong one). */
export function importAccept(nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator): string {
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  return ios ? '' : IMPORT_ACCEPT;
}
