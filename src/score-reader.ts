/** Experimental score-reader layout. Move existing controls, never clone their state. */
export function setScoreReaderLayout(root: HTMLElement, enabled: boolean) {
  const wasEnabled = root.classList.contains('score-reader-layout');
  if (enabled === wasEnabled) return;
  const transport = root.querySelector<HTMLElement>('.transport');
  const main = root.querySelector<HTMLElement>('.main');
  const dock = root.querySelector<HTMLElement>('.song-dock');
  const tracks = root.querySelector<HTMLElement>('.reader-tracks');
  const banner = root.querySelector<HTMLElement>('.preview-banner');
  const keypad = root.querySelector<HTMLElement>('.keypad');
  if (!transport || !main || !dock || !tracks || !banner || !keypad) return;

  // Close popups before moving their anchors. Inputs, handlers and state stay mounted.
  dock.querySelector<HTMLButtonElement>('.dock-toggle[aria-expanded="true"]')?.click();
  dock.querySelector<HTMLButtonElement>('.corner-btn.on')?.click();
  root.classList.toggle('score-reader-layout', enabled);
  tracks.hidden = !enabled;
  if (enabled) {
    root.insertBefore(transport, keypad);
    transport.append(dock);
  } else {
    root.insertBefore(transport, banner);
    main.append(dock);
  }
}

interface ReaderTrack { id: string; name: string; kind: string }

/** A quick track switcher; the full mixer is still the source of all track controls. */
export function renderReaderTracks(
  row: HTMLElement, tracks: readonly ReaderTrack[], selected: number, select: (index: number) => void,
) {
  const focused = row.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.track : undefined;
  const scroll = row.scrollLeft;
  const label = document.createElement('span');
  label.className = 'reader-tracks-label';
  label.textContent = 'Tracks';
  const buttons = tracks.map((track, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reader-track';
    button.dataset.track = track.id;
    button.setAttribute('aria-pressed', String(index === selected));
    button.title = track.kind === 'drums' ? track.name + ' � Drums' : track.name;
    button.textContent = track.name;
    button.addEventListener('click', () => select(index));
    return button;
  });
  row.replaceChildren(label, ...buttons);
  row.scrollLeft = scroll;
  if (focused) buttons.find((button) => button.dataset.track === focused)?.focus({ preventScroll: true });
}

