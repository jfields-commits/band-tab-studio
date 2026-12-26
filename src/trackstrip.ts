/** The instrument buttons above the tab. */
interface ReaderTrack { id: string; name: string; kind: string }

/** A quick track switcher; the full mixer is still the source of all track controls. */
export function renderReaderTracks(
  row: HTMLElement, tracks: readonly ReaderTrack[], selected: number, select: (index: number) => void,
) {
  const focused = row.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.track : undefined;
  const scroll = row.scrollLeft;
  const buttons = tracks.map((track, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reader-track';
    button.dataset.track = track.id;
    button.setAttribute('aria-pressed', String(index === selected));
    button.title = track.kind === 'drums' ? track.name + ' · Drums' : track.name;
    button.textContent = track.name;
    button.addEventListener('click', () => select(index));
    return button;
  });
  row.replaceChildren(...buttons);
  row.scrollLeft = scroll;
  if (focused) buttons.find((button) => button.dataset.track === focused)?.focus({ preventScroll: true });
}

