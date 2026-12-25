import './selection.css';
import { buildDock } from './dock';
import { setScoreReaderLayout, renderReaderTracks } from './score-reader';
import { Recording } from './recording';
import * as alphaTab from '@coderline/alphatab';
import { SongStore, SongSnap } from './store';
import './tone-panel.css';
import { SyncProvider, Presence, colorFor } from './sync';
import { songToTex } from './tex';
import { Palette, ToolHost, ToolCtx } from './palette';
import './editing.css';
import { LoopPasses, ScreenAwake, nextSpeed, sectionList, type Section } from './practice';
import { h, $, toast, promptText, modal, confirmBox, focusedByPointer } from './ui';
import { Versions } from './versions';
import { Talk, renderPanel as renderTalk, showBar, Anchor } from './comments';
import { renderRiffBank, saveRiffDialog, riffById, fitRiff } from './riffbank';
import { renderBranches, changedOnTrack, SongMeta, baseOf, mergePlan, MergeRequest } from './branches';
import { loadSnapshot } from './snapshot';
import { restoreWithBackup } from './restore';
import { picky, cleanBars, PickyAction } from './picky';
import {
  BeatData, NoteData, MasterBarData, DRUM_PIECES, DURATIONS, TUNINGS, AMP_PRESETS, tuningGroup, tuningName,
  midiToName, nameToMidi, clone, emptyBarBeats, TrackKind, ToneData, barTiming, beatsText, restsToFill, beatLength,
} from './model';
import { StudioEngine, AMPS, MasterSettings, GENRES, mark as markPerf } from './studio';
import { KITS } from './drums';
import { audioReady, releaseAudio, unlockAudio, watchAudioContext } from './audiounlock';
import { keypadOpen, saveKeypadOpen } from './keypadpref';
import { currentTheme, Theme } from './themes';

interface Clip {
  kind: 'bars' | 'beats';
  trackKind: TrackKind;
  masters?: MasterBarData[];
  bars?: BeatData[][];
  beats?: BeatData[];
}

interface Pos { bar: number; beat: number }

/** A bandmate who hasn't touched the song for this long shows as away: dimmed avatar, no cursor in the tab */
const AWAY_SECONDS = 60;

const cmpPos = (a: Pos, b: Pos) => a.bar - b.bar || a.beat - b.beat;

export class Editor {
  root: HTMLElement;
  store = new SongStore();
  sync: SyncProvider;
  api!: alphaTab.AlphaTabApi;
  track = 0;
  showAll = false;
  cur = { bar: 0, beat: 0, string: 1 };
  anchor: Pos | null = null;
  private fretBuf = '';
  private fretTimer = 0;
  private renderTimer = 0;
  private lastTex = '';
  private scoreArea!: HTMLDivElement;
  private atEl!: HTMLDivElement;
  private overlay!: HTMLDivElement;
  private palette: Palette;
  private editing = false;
  private playBtn!: HTMLButtonElement;
  private statusEl!: HTMLSpanElement;
  private peersEl!: HTMLDivElement;
  private trackList!: HTMLDivElement;
  private readerTracks!: HTMLElement;
  private drawer!: HTMLDivElement;
  private drawerTab = '';
  private titleInput!: HTMLInputElement;
  private posEl!: HTMLSpanElement;
  private mix = new Map<string, { mute: boolean; solo: boolean; vol: number }>();
  private preview: SongSnap | null = null;
  private versions!: Versions;
  talk: Talk;
  /** this song's list entry (title, and branchOf/branchName for a branch); set by main.ts before start() */
  meta: SongMeta = { id: '', title: '' };
  private destroyed = false;
  private rendering = false;
  private playerReady = false;
  private loopOn = false;
  /** what the loop plays (null = the whole song), kept while the selection moves on */
  private loopRange: [Pos, Pos] | null = null;
  private loopSection: number | null = null;
  private setLoop: (on: boolean) => void = () => {};
  private setSpeed: (percent: number) => void = () => {};
  private speedNow = 100;
  private trainer: { step: number; pass: number } | null = null;
  private onTrainer: () => void = () => {};
  private passes = new LoopPasses();
  private awake = new ScreenAwake();
  private stripTracks!: HTMLElement;
  private stripSections!: HTMLElement;
  private strip!: HTMLElement;
  private stripKey = '';
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private changeMix: () => void = () => {};
  private starting = false;
  private releaseTimer = 0;
  private unwatchAudio: () => void = () => {};
  private recording?: Recording;
  private soloCurrent!: HTMLButtonElement;
  onExit: () => void = () => {};
  studio: StudioEngine | null = null;
  private studioTimer = 0;
  private studioReady: Promise<void> = Promise.resolve();
  private studioDirty = true;
  private busyEl!: HTMLSpanElement;

  constructor(public songId: string, public songTitle: string, private userName: string, private seed: SongSnap | null) {
    this.sync = new SyncProvider(songId, this.store);
    this.sync.color = colorFor(userName);
    this.palette = new Palette(this.host(), () => { this.palette.hide(); this.drawOverlay(); });
    this.talk = new Talk(this.store, userName);
    this.root = this.buildUI();
    setScoreReaderLayout(this.root, currentTheme().id === 'score-reader');
    this.versions = new Versions({
      songId,
      snap: () => this.store.snap(),
      replaceAll: (s) => this.store.replaceAll(s),
      setPreview: (s) => { if (this.cmp) { this.cmp = null; this.root.classList.remove('comparing'); } this.setPreview(s); },
      banner: $('.preview-banner', this.root)!,
      panelOpen: () => this.drawerTab === 'versions' && !this.drawer.classList.contains('hidden'),
      drawerHead: (t) => this.drawerHead(t),
    });
    if (location.hostname === 'localhost') (window as any).__ed = this;
    this.root.style.setProperty('--me', this.sync.color);
  }

  // ======================= setup =======================
  async start() {
    this.setStatus('saving');
    this.sync.onStatus = (s) => this.setStatus(s);
    this.sync.onPeers = (p) => this.renderPeers(p);
    this.sync.onAuthLost = () => { toast('Session expired, please sign in again'); void this.sync.saveLocal().then(() => location.reload()); };
    try {
      await this.sync.start();
    } catch (e) {
      toast('Could not load the song. Check your connection.');
      throw e;
    }
    if (this.store.isEmpty() && this.seed) this.store.replaceAll(this.seed);
    if (this.store.isEmpty()) this.store.replaceAll((await import('./seed')).blankSong(this.songTitle));
    this.store.undo.clear();
    this.checkRepeats(false);
    this.initAlphaTab();
    this.store.onChange((local) => {
      if (local) this.versions.markDirty();
      this.checkRepeats(local);
      this.studioDirty = true;
      this.scheduleStudio(600);
      this.clampCursor();
      this.scheduleRender();
      this.renderSide();
      if (local) this.scheduleIndex();
      this.noteChanges(local);
    });
    this.noteChanges(false);
    this.store.onTalk(() => this.onTalkChange());
    this.renderSide();
    this.scheduleIndex(3000);
    this.scheduleRender(0);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('bts-theme', this.onTheme as EventListener);
    this.versions.start();
    this.showBranchTag();
    void this.pendingMerge();
    picky().setHost(this.pickyHost());
  }

  destroy() {
    this.destroyed = true;
    this.palette.hide();
    this.recording?.dispose();
    this.studio?.pause();
    this.awake.destroy();
    clearTimeout(this.releaseTimer);
    this.unwatchAudio();
    releaseAudio(this.studio?.ctx);
    window.removeEventListener('resize', this.fitTitle);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('bts-theme', this.onTheme as EventListener);
    this.versions.destroy();
    picky().setHost(null);
    clearTimeout(this.indexTimer);
    if (this.store.snap().tracks.length) this.sendIndex();
    this.followBar?.remove();
    this.sync.stop();
    try { this.api?.destroy(); } catch { /* ignore */ }
    this.root.remove();
  }

  private initAlphaTab() {
    const settings: any = {
      core: { fontDirectory: '/font/', includeNoteBounds: true, logLevel: 'warning' },
      display: { layoutMode: alphaTab.LayoutMode.Page, scale: window.innerWidth < 640 ? 0.8 : 1.05, staveProfile: alphaTab.StaveProfile.Default,
        resources: (() => { const c = currentTheme().score; return {
          mainGlyphColor: c.main, secondaryGlyphColor: c.secondary, staffLineColor: c.staff, barSeparatorColor: c.bar,
          barNumberColor: c.secondary, scoreInfoColor: c.main,
        }; })() },
      notation: { rhythmMode: alphaTab.TabRhythmMode.ShowWithBars, elements: { scoreTitle: false, scoreSubTitle: false, scoreArtist: false, scoreAlbum: false, scoreWords: false, scoreMusic: false, scoreWordsAndMusic: false, scoreCopyright: false, guitarTuning: true, trackNames: false } },
      player: {
        enablePlayer: true, enableCursor: true, enableUserInteraction: false,
        playerMode: alphaTab.PlayerMode.EnabledExternalMedia, scrollElement: this.scoreArea, scrollOffsetY: -60,
      },
    };
    this.api = new alphaTab.AlphaTabApi(this.atEl, settings);
    if (location.hostname === 'localhost') { (window as any).__api = this.api; (window as any).__alphaTab = alphaTab; }
    this.api.renderStarted.on(() => { this.rendering = true; });
    this.api.postRenderFinished.on(() => { this.rendering = false; this.drawOverlay(); });
    this.studio = new StudioEngine();
    try { this.studio.hq = localStorage.getItem('bts-hq') === 'on'; } catch { /* ignore */ }
    if (location.hostname === 'localhost') (window as any).__studio = this.studio;
    this.studio.onBusy = (busy, msg) => { if (this.busyEl) { this.busyEl.textContent = busy ? (msg ?? 'Working…') : ''; this.busyEl.classList.toggle('on', busy); } };
    this.studio.onNotice = (m) => toast(m, 6000);
    this.studio.onStartFailed = () => { try { if (this.api.playerState === alphaTab.synth.PlayerState.Playing) this.api.stop(); } catch { /* ignore */ } this.updateTransport(); };
    // iOS only allows audio to start inside a tap: unlock on every kind of gesture, synchronously
    // (only while a song is starting or playing: a tap on a quiet page must not take the sound from another app)
    const wake = () => { if (this.studio && !this.destroyed && (this.starting || this.studio.sounding) && this.studio.ctx.state !== 'running') void unlockAudio(this.studio.ctx).catch(() => {}); };
    for (const ev of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(ev, wake, { capture: true });
    this.unwatchAudio = watchAudioContext(this.studio.ctx, () => !!this.studio?.sounding, () => this.onInterrupted());
    const mixSaved = this.store.meta.get('mix');
    if (mixSaved) this.studio.setMaster(mixSaved);
    const attach = () => {
      const out = (this.api.player as any)?.output as alphaTab.synth.IExternalMediaSynthOutput | undefined;
      if (out && this.studio && out.handler !== (this.recording ?? this.studio)) { out.handler = this.recording ?? this.studio; this.studio.output = out; }
    };
    attach();
    this.api.playerReady.on(() => { attach(); this.playerReady = true; this.applyMixer(); this.updateTransport(); });
    this.api.playerStateChanged.on(() => this.updateTransport());
    this.api.playerPositionChanged.on((e) => {
      this.posEl.textContent = fmtTime(e.currentTime) + ' / ' + fmtTime(e.endTime);
      this.trainerTick(e.currentTick, e.endTick);
      if (this.api.playerState === alphaTab.synth.PlayerState.Playing) this.sync.markActive(); // listening counts as here
    });
    this.api.error.on((e) => console.warn('alphaTab', e));

    this.api.scoreLoaded.on(() => { markPerf('scoreLoaded'); this.studioDirty = true; this.scheduleStudio(0); this.applyMixer(); if (this.loopOn) this.applyLoop(false); });
  }

  private onTheme = (e: CustomEvent<Theme>) => {
    setScoreReaderLayout(this.root, e.detail.id === 'score-reader');
    const c = e.detail.score;
    const r: any = this.api.settings.display.resources;
    const C = alphaTab.model.Color;
    r.mainGlyphColor = C.fromJson(c.main); r.secondaryGlyphColor = C.fromJson(c.secondary);
    r.staffLineColor = C.fromJson(c.staff); r.barSeparatorColor = C.fromJson(c.bar);
    r.barNumberColor = C.fromJson(c.secondary); r.scoreInfoColor = C.fromJson(c.main);
    this.api.updateSettings();
    this.api.render();
  };

  // ======================= studio tone =======================
  private scheduleStudio(ms = 700) {
    clearTimeout(this.studioTimer);
    this.studioTimer = window.setTimeout(() => { this.studioReady = this.studioReady.then(() => this.syncStudio()); }, ms);
  }
  private async syncStudio() {
    if (!this.studio || !this.api.score) return;
    // what's on screen: the song, or the version / branch being previewed (so Play sounds like what you see)
    const song = this.currentSong();
    const base = JSON.stringify([song.master, song.tempo]);
    const tracks = song.tracks.map((t) => ({
      id: t.id, kind: t.kind, tone: t.tone,
      key: base + JSON.stringify([t.bars, t.tuning, t.capo, AMP_PRESETS[t.tone.amp]?.program]),
    }));
    this.studio.bpm = song.tempo;
    try {
      await this.studio.sync(this.api, tracks, base);
      this.studioDirty = false;
      this.applyMixer();
    } catch (e) {
      console.error(e);
      toast('Could not prepare the studio tone. Try reloading the page.');
    }
  }

  // ======================= rendering =======================
  private currentSong(): SongSnap {
    return this.preview ?? this.store.snap();
  }

  scheduleRender(ms = 40) {
    clearTimeout(this.renderTimer);
    this.renderTimer = window.setTimeout(() => this.render(), ms);
  }

  private render() {
    if (this.destroyed || !this.api) return;
    const song = this.currentSong();
    if (!song.tracks.length) return;
    this.track = Math.min(this.track, song.tracks.length - 1);
    const tex = songToTex(song);
    const tracks = this.showAll ? song.tracks.map((_, i) => i) : [this.track];
    const key = tex + '|' + tracks.join(',');
    if (key === this.lastTex) { this.drawOverlay(); return; }
    this.lastTex = key;
    const wasPlaying = this.api.playerState === alphaTab.synth.PlayerState.Playing;
    const tick = this.api.tickPosition;
    try {
      this.api.tex(tex, tracks);
    } catch (e) {
      console.error(e);
      toast('Something in this song could not be drawn. Undo the last change.');
    }
    if (wasPlaying) {
      // keep the song playing from about the same spot after an edit
      setTimeout(() => { this.api.tickPosition = tick; this.api.play(); }, 300);
    }
  }

  /** alphaTab beat object for our position */
  private atBeat(ti: number, bi: number, idx: number): alphaTab.model.Beat | null {
    const tr = this.api.score?.tracks[ti];
    const bar = tr?.staves[0]?.bars[bi];
    const beats = bar?.voices[0]?.beats;
    if (!beats?.length) return null;
    return beats[Math.min(idx, beats.length - 1)] ?? null;
  }

  private stringY(bb: alphaTab.rendering.BeatBounds, string: number, strings: number): number {
    // Use a note on this beat as the reference if there is one; otherwise estimate from the bar box.
    const bar = bb.barBounds;
    const notes = bb.notes ?? [];
    if (notes.length >= 2) {
      const a = notes[0], b = notes[notes.length - 1];
      const sa = strings - a.note.string + 1, sb = strings - b.note.string + 1;
      if (sa !== sb) {
        const ya = a.noteHeadBounds.y + a.noteHeadBounds.h / 2, yb = b.noteHeadBounds.y + b.noteHeadBounds.h / 2;
        return ya + ((string - sa) * (yb - ya)) / (sb - sa);
      }
    }
    const sp = this.lineSpacing();
    if (notes.length === 1) {
      const a = notes[0];
      const sa = strings - a.note.string + 1;
      return a.noteHeadBounds.y + a.noteHeadBounds.h / 2 + (string - sa) * sp;
    }
    const top = this.tabTop(bar, strings);
    return top + (string - 1) * sp;
  }
  private spacingCache = 0;
  private lineSpacing(): number {
    if (this.spacingCache) return this.spacingCache;
    // measure from any rendered chord with two different strings
    const lookup = this.api.renderer.boundsLookup;
    if (lookup) {
      for (const sys of lookup.staffSystems) for (const mb of sys.bars) for (const bar of mb.bars) for (const beat of bar.beats) {
        const ns = beat.notes ?? [];
        if (ns.length >= 2 && ns[0].note.string !== ns[ns.length - 1].note.string) {
          const d = (ns[ns.length - 1].noteHeadBounds.y - ns[0].noteHeadBounds.y) / (ns[0].note.string - ns[ns.length - 1].note.string);
          if (d > 2) { this.spacingCache = Math.abs(d); return this.spacingCache; }
        }
      }
    }
    return 11 * 1.05;
  }
  private tabTopOffset = new Map<string, number>();
  private tabTop(bar: alphaTab.rendering.BarBounds, strings: number): number {
    // Learn the offset from the bar box top to string 1 from any bar that has notes in this staff line.
    const sys = bar.masterBarBounds.staffSystemBounds;
    const key = sys ? String(sys.index) : 'x';
    const cached = this.tabTopOffset.get(key);
    if (cached !== undefined) return bar.realBounds.y + cached;
    const sp = this.lineSpacing();
    if (sys) {
      for (const mb of sys.bars) for (const b of mb.bars) {
        if (b.bar.staff.track.index !== bar.bar.staff.track.index) continue;
        for (const beat of b.beats) {
          const n = beat.notes?.[0];
          if (n) {
            const s = strings - n.note.string + 1;
            const off = n.noteHeadBounds.y + n.noteHeadBounds.h / 2 - (s - 1) * sp - b.realBounds.y;
            this.tabTopOffset.set(key, off);
            return bar.realBounds.y + off;
          }
        }
      }
    }
    // fallback: center the strings in the bar box
    return bar.realBounds.y + Math.max(0, (bar.realBounds.h - (strings - 1) * sp) / 2) - sp;
  }

  private drawOverlay() {
    if (!this.api?.renderer?.boundsLookup) return;
    this.spacingCache = 0;
    this.tabTopOffset.clear();
    this.overlay.innerHTML = '';
    const song = this.currentSong();
    const tr = song.tracks[this.track];
    if (!tr) return;
    const lookup = this.api.renderer.boundsLookup;
    const strings = tr.kind === 'drums' ? DRUM_PIECES.length : tr.tuning.length;

    // selection
    const range = this.selRange();
    if (range && this.selIsWholeBars(range)) {
      for (let bi = range[0].bar; bi <= range[1].bar; bi++) {
        const ab = this.atBeat(this.track, bi, 0);
        const bb = ab && lookup.findBeat(ab);
        if (!bb) continue;
        const rb = bb.barBounds.realBounds;
        this.overlay.append(h('div', { class: 'sel bar', style: { left: rb.x + 'px', top: rb.y + 'px', width: rb.w + 'px', height: rb.h + 'px' } }));
      }
    } else if (range) {
      for (let bi = range[0].bar; bi <= range[1].bar; bi++) {
        const beats = tr.bars[bi] ?? [];
        const from = bi === range[0].bar ? range[0].beat : 0;
        const to = bi === range[1].bar ? range[1].beat : beats.length - 1;
        for (let k = from; k <= to; k++) {
          const ab = this.atBeat(this.track, bi, k);
          const bb = ab && lookup.findBeat(ab);
          if (!bb) continue;
          const bar = bb.barBounds.realBounds;
          this.overlay.append(h('div', { class: 'sel', style: { left: bb.visualBounds.x - 3 + 'px', top: bar.y + 'px', width: Math.max(14, bb.visualBounds.w + 6) + 'px', height: bar.h + 'px' } }));
        }
      }
    }

    // bandmates' cursors, in their own color with their name
    for (const p of this.sync.peers) {
      if (p.track !== this.track || (p.idle ?? 0) > AWAY_SECONDS) continue; // away: no cursor in the tab
      const ab = this.atBeat(this.track, p.bar, p.beat);
      const bb = ab && lookup.findBeat(ab);
      if (!bb) continue;
      const bar = bb.barBounds.realBounds;
      const px = bb.visualBounds.x - 4, pw = Math.max(16, bb.visualBounds.w + 8);
      this.overlay.append(h('div', { class: 'peer', style: { left: px + 'px', top: bar.y + 'px', width: pw + 'px', height: bar.h + 'px', borderColor: p.color, background: p.color + '14' } }));
      let tagY = bar.y - 2;
      if (tr.kind !== 'drums') {
        const sp = this.lineSpacing();
        const y = this.stringY(bb, Math.min(p.string || 1, strings), strings);
        this.overlay.append(h('div', { class: 'peer-note', style: { left: px + 1 + 'px', top: y - sp / 2 - 1 + 'px', width: pw - 2 + 'px', height: sp + 2 + 'px', borderColor: p.color } }));
        tagY = y - sp / 2 - 1;
      }
      this.overlay.append(h('div', { class: 'peer-tag', style: { left: px + 'px', top: tagY + 'px', background: p.color } }, p.name));
    }

    // comparing with a branch: outline the bars that differ
    if (this.cmp) {
      const tid = this.store.snap().tracks[this.track]?.id;
      if (tid && this.cmp.tid !== tid) { this.cmp.tid = tid; this.cmp.diff = [...changedOnTrack(this.store.snap(), this.cmp.other, tid)]; }
      const lookup2 = this.api.renderer.boundsLookup;
      for (const bi of this.cmp.diff) {
        const ab = this.atBeat(this.track, bi, 0);
        const bb = ab && lookup2.findBeat(ab);
        if (!bb) continue;
        const rb = bb.barBounds.realBounds;
        this.overlay.append(h('div', { class: 'diff-bar', style: { left: rb.x + 'px', top: rb.y + 'px', width: rb.w + 'px', height: rb.h + 'px' } }));
      }
    }
    // comments and reactions on bars
    if (!this.preview) this.drawTalkMarkers();

    // bars that don't add up to their time signature (#9)
    if (this.editing && !this.preview) this.drawBarTiming(tr.bars, song.master);

    // cursor
    if (this.preview) return;
    const ab = this.atBeat(this.track, this.cur.bar, this.cur.beat);
    const bb = ab && lookup.findBeat(ab);
    if (!bb) return;
    const bar = bb.barBounds.realBounds;
    const x = bb.visualBounds.x - 3;
    const w = Math.max(16, bb.visualBounds.w + 6);
    this.overlay.append(h('div', { class: 'cur-beat', style: { left: x + 'px', top: bar.y + 'px', width: w + 'px', height: bar.h + 'px' } }));
    if (tr.kind !== 'drums') {
      const y = this.stringY(bb, this.cur.string, strings);
      const sp = this.lineSpacing();
      this.overlay.append(h('div', { class: 'cur-note', style: { left: x + 'px', top: y - sp / 2 - 1 + 'px', width: w + 'px', height: sp + 2 + 'px' } },
        this.fretBuf ? h('b', null, this.fretBuf) : null));
    }
    if (this.editing) {
      this.overlay.append(h('button', {
        class: 'bar-menu', title: 'Notation and selection tools', 'aria-label': 'Notation tools for bar ' + (this.cur.bar + 1),
        'aria-expanded': String(this.palette.visible),
        style: { left: Math.max(0, bar.x + bar.w - 28) + 'px', top: Math.max(0, bar.y - 6) + 'px' },
        onmousedown: (e: Event) => e.stopPropagation(),
        onclick: () => {
          if (this.palette.visible) this.palette.hide(); else this.palette.show();
          this.drawOverlay();
        },
      }, '⋮'));
      if (this.palette.visible) {
        this.updatePalette();
        this.palette.place(bar.x + this.atEl.offsetLeft, bar.y + this.atEl.offsetTop, bar.w, bar.h, this.scoreArea);
      }
    }
    // keep cursor in view
    const area = this.scoreArea;
    const top = bar.y + this.atEl.offsetTop, bottom = top + bar.h;
    if (top < area.scrollTop + 10 || bottom > area.scrollTop + area.clientHeight - 10) {
      if (this.api.playerState !== alphaTab.synth.PlayerState.Playing) area.scrollTo({ top: Math.max(0, top - 80), behavior: 'smooth' });
    }
  }

  /** Where the little tags above a bar go: just clear of the top string, so they never cover fret numbers */
  private tagTop(bb: alphaTab.rendering.BeatBounds) {
    const tr = this.tr();
    if (!tr || tr.kind === 'drums') return bb.barBounds.realBounds.y - 16;
    return this.stringY(bb, 1, tr.tuning.length) - this.lineSpacing() / 2 - 17;
  }

  /** Small "1 beat left" / "1 beat too many" tag at the top right of every bar that doesn't add up */
  private drawBarTiming(bars: BeatData[][], master: MasterBarData[]) {
    const lookup = this.api.renderer.boundsLookup!;
    bars.forEach((beats, bi) => {
      const m = master[bi];
      if (!m) return;
      const t = barTiming(beats, m.num, m.den);
      if (t.status === 'full') return;
      const ab = this.atBeat(this.track, bi, 0);
      const bb = ab && lookup.findBeat(ab);
      if (!bb) return;
      const rb = bb.barBounds.realBounds;
      const amount = beatsText(t.remaining, m.den);
      const pos = { left: rb.x + rb.w - 3 + 'px', top: this.tagTop(bb) + 'px' }; // just above the staff, right end
      const stop = (e: Event) => e.stopPropagation();
      if (t.status === 'under') {
        const fill = restsToFill(t.remaining).length > 0;
        this.overlay.append(h('button', {
          class: 'bar-time under', style: pos, onmousedown: stop,
          title: fill ? `Bar ${bi + 1} needs ${amount} more. Click to fill it with rests (Ctrl+Z undoes it).` : `Bar ${bi + 1} needs ${amount} more.`,
          'aria-label': `Bar ${bi + 1}: ${amount} remaining.${fill ? ' Fill with rests' : ''}`,
          onclick: fill ? () => this.fillRests([bi]) : undefined,
        }, `${amount} left`, fill ? h('span', { class: 'bt-fill' }, ' · Fill') : null));
      } else {
        this.overlay.append(h('span', {
          class: 'bar-time over', style: pos, role: 'note',
          title: `Bar ${bi + 1} has ${amount} too many for ${m.num}/${m.den}. Shorten or delete a note.`,
        }, `${amount} too many`));
      }
    });
  }

  /** Top up short bars with rests at the end, in one undo step */
  private fillRests(bis: number[]) {
    if (this.preview) return;
    const s = this.store.snap();
    let filled = 0;
    this.store.t(() => {
      for (const bi of bis) {
        const m = s.master[bi];
        const beats = s.tracks[this.track]?.bars[bi];
        if (!m || !beats) continue;
        const t = barTiming(beats, m.num, m.den);
        if (t.status !== 'under') continue;
        const add = restsToFill(t.remaining);
        if (!add.length) continue;
        this.store.setBar(this.track, bi, [...clone(beats), ...add]);
        filled++;
      }
    });
    if (filled) toast(`Filled ${filled === 1 && bis.length === 1 ? `bar ${bis[0] + 1}` : `${filled} bar${filled > 1 ? 's' : ''}`} with rests. Ctrl+Z undoes it.`);
    else toast(bis.length === 1 ? `Bar ${bis[0] + 1} is already full` : 'Those bars are already full');
  }

  // ======================= model access =======================
  // ---------- "apply to matching bars" ----------
  private repByTrack = new Map<string, string[]>();
  private repTrack = -1;
  private repBar = -1;
  private repOrig = '';
  private repBtn: HTMLElement | null = null;

  /** After an edit to one bar, offer to copy it onto every other bar that matched it before the edit */
  private checkRepeats(local: boolean) {
    const song = this.store.snap();
    const tr = song.tracks[this.track];
    const keys = tr ? tr.bars.map((b) => JSON.stringify(b)) : [];
    const prev = tr ? this.repByTrack.get(tr.id) : undefined;
    // remember every track's bars, so the first edit after switching tracks is caught too
    this.repByTrack = new Map(song.tracks.map((t) => [t.id, t === tr ? keys : t.bars.map((b) => JSON.stringify(b))]));
    if (this.repTrack !== this.track) { this.repTrack = this.track; this.repBar = -1; this.hideRepeatBtn(); }
    if (!prev || !local) { this.refreshRepeatBtn(keys); return; }
    if (prev.length !== keys.length) { this.repBar = -1; this.hideRepeatBtn(); return; }
    const changed: number[] = [];
    for (let i = 0; i < keys.length; i++) if (keys[i] !== prev[i]) changed.push(i);
    if (changed.length !== 1) { if (changed.length > 1) { this.repBar = -1; this.hideRepeatBtn(); } return; }
    const i = changed[0];
    // a series of edits to the same bar still compares against how it looked before the first one
    if (this.repBar !== i) { this.repBar = i; this.repOrig = prev[i]; }
    this.refreshRepeatBtn(keys);
  }

  private refreshRepeatBtn(keys: string[]) {
    if (!this.editing) return this.hideRepeatBtn();
    const i = this.repBar;
    if (i < 0 || i >= keys.length || keys[i] === this.repOrig) { this.hideRepeatBtn(); return; }
    const matches = keys.map((k, j) => (j !== i && k === this.repOrig ? j : -1)).filter((j) => j >= 0);
    if (!matches.length) { this.hideRepeatBtn(); return; }
    const list = matches.slice(0, 6).map((j) => j + 1).join(', ') + (matches.length > 6 ? ', …' : '');
    if (!this.repBtn) {
      this.repBtn = h('div', { class: 'repeat-apply' });
      this.scoreArea.parentElement?.append(this.repBtn);
    }
    this.repBtn.innerHTML = '';
    this.repBtn.append(
      h('button', { class: 'primary', title: `Bar ${i + 1} used to look exactly like these bars`, onclick: () => this.applyToMatches(i, matches) },
        `Apply to ${matches.length} matching bar${matches.length > 1 ? 's' : ''} (${list})`),
      h('button', { class: 'ghost', title: 'Dismiss', onclick: () => { this.repBar = -1; this.hideRepeatBtn(); } }, '✕'));
  }

  private applyToMatches(from: number, targets: number[]) {
    const bar = this.tr()?.bars[from];
    if (!bar) return;
    this.repBar = -1;
    this.hideRepeatBtn();
    this.store.setBars(this.track, targets, bar);
    toast(`Bar ${from + 1} copied to ${targets.length} bar${targets.length > 1 ? 's' : ''}. Ctrl+Z undoes it.`);
  }

  private hideRepeatBtn() { this.repBtn?.remove(); this.repBtn = null; }

  private tr() { return this.store.snap().tracks[this.track]; }
  private bars() { return this.tr()?.bars ?? []; }
  private beat(): BeatData | null { return this.bars()[this.cur.bar]?.[this.cur.beat] ?? null; }
  private master(): MasterBarData | null { return this.store.snap().master[this.cur.bar] ?? null; }
  private isDrums() { return this.tr()?.kind === 'drums'; }
  private strings() { const t = this.tr(); return t.kind === 'drums' ? DRUM_PIECES.length : t.tuning.length; }
  private noteAtCursor(): NoteData | null {
    const b = this.beat();
    if (!b || b.rest) return null;
    return b.notes.find((n) => n.s === this.cur.string) ?? null;
  }

  private clampCursor() {
    const s = this.store.snap();
    if (!s.tracks.length) return;
    if (this.track >= s.tracks.length) this.track = s.tracks.length - 1;
    const bars = s.tracks[this.track].bars;
    this.cur.bar = Math.max(0, Math.min(this.cur.bar, bars.length - 1));
    const n = bars[this.cur.bar]?.length ?? 1;
    this.cur.beat = Math.max(0, Math.min(this.cur.beat, n - 1));
    this.cur.string = Math.max(1, Math.min(this.cur.string, this.strings()));
  }

  private moveTo(bar: number, beat: number, keepSel = false) {
    if (!keepSel) this.anchor = null;
    queueMicrotask(() => this.pickyNudge());
    this.cur.bar = bar; this.cur.beat = beat;
    this.clampCursor();
    this.fretBuf = '';
    this.sync.setCursor(this.track, this.cur.bar, this.cur.beat, this.cur.string);
    this.drawOverlay();
  }

  private step(dir: 1 | -1, keepSel = false) {
    const bars = this.bars();
    let { bar, beat } = this.cur;
    beat += dir;
    if (beat < 0) { if (bar === 0) beat = 0; else { bar--; beat = bars[bar].length - 1; } }
    else if (beat >= bars[bar].length) { if (bar < bars.length - 1) { bar++; beat = 0; } else beat = bars[bar].length - 1; }
    this.moveTo(bar, beat, keepSel);
  }

  private selRange(): [Pos, Pos] | null {
    if (!this.anchor) return null;
    const a = this.anchor, b = { bar: this.cur.bar, beat: this.cur.beat };
    return cmpPos(a, b) <= 0 ? [a, b] : [b, a];
  }
  private selIsWholeBars(r: [Pos, Pos]) {
    const bars = this.bars();
    return r[0].beat === 0 && r[1].beat >= (bars[r[1].bar]?.length ?? 1) - 1;
  }

  // ======================= editing =======================
  private editBeat(fn: (b: BeatData) => void, all = true) {
    if (this.preview) return toast('Previewing a version. Restore it or go back to edit.');
    const range = all ? this.selRange() : null;
    if (range) {
      this.store.t(() => {
        const bars = this.bars();
        for (let bi = range[0].bar; bi <= range[1].bar; bi++) {
          const from = bi === range[0].bar ? range[0].beat : 0;
          const to = bi === range[1].bar ? range[1].beat : bars[bi].length - 1;
          for (let k = from; k <= to; k++) {
            const b = clone(bars[bi][k]);
            fn(b);
            this.store.setBeat(this.track, bi, k, b);
          }
        }
      });
    } else {
      const b = clone(this.beat() ?? { d: 4, rest: true, notes: [] });
      fn(b);
      this.store.setBeat(this.track, this.cur.bar, this.cur.beat, b);
    }
  }

  private enterFret(f: number) {
    this.editBeat((b) => {
      b.rest = false;
      const n = b.notes.find((x) => x.s === this.cur.string);
      if (n) n.f = f; else b.notes.push({ s: this.cur.string, f });
    }, false);
  }

  private toggleDrum(row: number) {
    this.editBeat((b) => {
      const i = b.notes.findIndex((n) => n.s === row);
      if (i >= 0) b.notes.splice(i, 1); else b.notes.push({ s: row, f: 0 });
      b.rest = b.notes.length === 0;
    }, false);
    this.cur.string = row + 1;
  }

  private deleteNote() {
    const range = this.selRange();
    if (range) { this.editBeat((b) => { b.notes = []; b.rest = true; }); return; }
    this.editBeat((b) => {
      const target = this.isDrums() ? this.cur.string - 1 : this.cur.string;
      const i = b.notes.findIndex((n) => n.s === target);
      if (i >= 0) b.notes.splice(i, 1); else b.notes = [];
      if (!b.notes.length) b.rest = true;
    }, false);
  }

  private host(): ToolHost {
    const self = this;
    return {
      setDuration(d) { self.editBeat((b) => { b.d = d; }); },
      toggleBeat(key, value = true) {
        const cur = self.beat()?.[key];
        const on = value === true ? !cur : cur !== value;
        self.editBeat((b) => { if (on) (b as any)[key] = value; else delete (b as any)[key]; });
      },
      toggleNote(key, value = true) {
        const target = self.isDrums() ? self.cur.string - 1 : self.cur.string;
        const curNote = self.beat()?.notes.find((n) => n.s === target) ?? self.beat()?.notes[0];
        const curVal = curNote?.[key];
        const on = value === true ? !curVal : curVal !== value;
        const hasSel = !!self.selRange();
        self.editBeat((b) => {
          const targets = hasSel ? b.notes : b.notes.filter((n) => n.s === target);
          const list = targets.length ? targets : b.notes; // whole chord if cursor string is empty
          for (const n of list) { if (on) (n as any)[key] = value; else delete (n as any)[key]; }
        });
      },
      toggleRest() {
        self.editBeat((b) => { b.rest = !b.rest; if (b.rest) b.notes = []; });
      },
      setDynamic(d) { const cur = self.beat()?.dyn; self.editBeat((b) => { if (cur === d) delete b.dyn; else b.dyn = d; }); },
      setTremolo(v) { const cur = self.beat()?.trem; self.editBeat((b) => { if (cur === v) delete b.trem; else b.trem = v; }); },
      barAction: (a) => void self.barAction(a),
      beatText: async () => {
        const t = await promptText('Text above this beat', self.beat()?.txt ?? '', 'e.g. "build up"');
        if (t === null) return;
        self.editBeat((b) => { if (t.trim()) b.txt = t.trim(); else delete b.txt; }, false);
      },
      barNote: () => void self.barNote(),
      action: (a) => self.action(a),
    };
  }

  /** A short note above a bar for whoever plays or edits it. Stored as text on the bar's first beat,
   *  so it shows in the tab, survives Guitar Pro export and moves with the bar. */
  private async barNote() {
    if (this.preview) return toast('Previewing a version. Restore it or go back to edit.');
    const range = this.selRange();
    const from = range ? range[0].bar : this.cur.bar;
    const to = range ? range[1].bar : this.cur.bar;
    const bars = this.bars();
    const cur = bars[from]?.[0]?.txt ?? '';
    const where = from === to ? `bar ${from + 1}` : `bars ${from + 1}–${to + 1}`;
    const t = await promptText(`Note above ${where}`, cur, 'e.g. "play this softly"');
    if (t === null) return;
    const text = t.trim().slice(0, 120);
    this.store.t(() => {
      const now = this.bars();
      for (let bi = from; bi <= to; bi++) {
        const b = clone(now[bi]?.[0] ?? { d: 4, rest: true, notes: [] });
        if (text) b.txt = text; else delete b.txt;
        this.store.setBeat(this.track, bi, 0, b);
      }
    });
    toast(text ? `Note added above ${where}` : `Note removed from ${where}`);
  }

  private async barAction(a: 'ro' | 'rc' | 'alt' | 'dbl' | 'ts' | 'tempo' | 'section') {
    const mb = this.master();
    if (!mb || this.preview) return;
    const range = this.selRange();
    const bars = range ? [range[0].bar, range[1].bar] : [this.cur.bar, this.cur.bar];
    if (a === 'ro') this.store.setMaster(bars[0], { ro: !mb.ro });
    if (a === 'dbl') this.store.setMaster(bars[1], { dbl: !mb.dbl });
    if (a === 'rc') {
      if (range && !this.store.snap().master[bars[0]].ro) this.store.setMaster(bars[0], { ro: true });
      const end = this.store.snap().master[bars[1]];
      const v = await promptText('Repeat end: play how many times? (0 removes it)', String(end.rc ?? 2));
      if (v === null) return;
      const n = parseInt(v, 10);
      this.store.setMaster(bars[1], { rc: n > 1 ? Math.min(n, 16) : undefined });
    }
    if (a === 'alt') {
      const v = await promptText('Alternate ending number (0 removes it)', String(mb.alt ?? 1));
      if (v === null) return;
      const n = parseInt(v, 10);
      this.store.setMaster(this.cur.bar, { alt: n > 0 ? (1 << (n - 1)) : undefined });
    }
    if (a === 'ts') {
      const v = await promptText('Time signature from this bar on (like 4/4, 7/8)', `${mb.num}/${mb.den}`);
      if (!v) return;
      const m = /^(\d+)\s*\/\s*(\d+)$/.exec(v.trim());
      if (!m || ![1, 2, 4, 8, 16, 32].includes(+m[2]) || +m[1] < 1 || +m[1] > 32) return toast('Use a format like 4/4, 3/4, 6/8 or 7/8');
      const num = +m[1], den = +m[2];
      this.store.t(() => {
        const all = this.store.snap().master;
        for (let i = bars[0]; i < all.length; i++) {
          if (i > bars[0] && (all[i].num !== mb.num || all[i].den !== mb.den)) break;
          this.store.setMaster(i, { num, den });
          // refill bars that are still empty
          this.store.snap().tracks.forEach((t, ti) => {
            if ((t.bars[i] ?? []).every((b) => b.rest)) this.store.setBar(ti, i, emptyBarBeats(num, den));
          });
        }
      });
    }
    if (a === 'tempo') {
      const v = await promptText('Tempo (BPM) from this bar. Leave empty to remove.', String(mb.tempo ?? this.store.snap().tempo));
      if (v === null) return;
      const n = parseInt(v, 10);
      if (this.cur.bar === 0 && n) this.store.setMeta('tempo', n);
      else this.store.setMaster(this.cur.bar, { tempo: n > 20 && n < 400 ? n : undefined });
    }
    if (a === 'section') {
      const v = await promptText('Section name (Intro, Verse, Chorus…). Empty removes it.', mb.section ?? '');
      if (v === null) return;
      this.store.setMaster(this.cur.bar, { section: v.trim() || undefined });
    }
  }

  // ---------- clipboard ----------
  private copy(cut = false) {
    const range = this.selRange() ?? [{ ...this.cur }, { ...this.cur }];
    const tr = this.tr();
    let clip: Clip;
    if (this.selIsWholeBars(range) && (this.anchor || range[0].bar !== range[1].bar)) {
      const s = this.store.snap();
      clip = {
        kind: 'bars', trackKind: tr.kind,
        masters: s.master.slice(range[0].bar, range[1].bar + 1).map((m) => ({ num: m.num, den: m.den })),
        bars: tr.bars.slice(range[0].bar, range[1].bar + 1).map((b) => clone(b)),
      };
    } else {
      const beats: BeatData[] = [];
      for (let bi = range[0].bar; bi <= range[1].bar; bi++) {
        const from = bi === range[0].bar ? range[0].beat : 0;
        const to = bi === range[1].bar ? range[1].beat : tr.bars[bi].length - 1;
        for (let k = from; k <= to; k++) beats.push(clone(tr.bars[bi][k]));
      }
      clip = { kind: 'beats', trackKind: tr.kind, beats };
    }
    localStorage.setItem('bts-clip', JSON.stringify(clip));
    toast(clip.kind === 'bars' ? `Copied ${clip.bars!.length} bar${clip.bars!.length > 1 ? 's' : ''}` : `Copied ${clip.beats!.length} beat${clip.beats!.length > 1 ? 's' : ''}`);
    if (cut) {
      if (clip.kind === 'bars') this.store.t(() => { for (let bi = range[0].bar; bi <= range[1].bar; bi++) { const m = this.store.snap().master[bi]; this.store.setBar(this.track, bi, emptyBarBeats(m.num, m.den)); } });
      else this.editBeat((b) => { b.rest = true; b.notes = []; });
    }
  }

  private readClip(): Clip | null {
    try { return JSON.parse(localStorage.getItem('bts-clip') || 'null'); } catch { return null; }
  }

  private fitNotes(beats: BeatData[], fromKind: TrackKind): BeatData[] {
    const toKind = this.tr().kind;
    if ((fromKind === 'drums') === (toKind === 'drums')) {
      const max = this.strings();
      return beats.map((b) => ({ ...b, notes: b.notes.filter((n) => toKind === 'drums' ? n.s < max : n.s <= max) }));
    }
    // drums <-> pitched: keep rhythm only
    return beats.map((b) => ({ d: b.d, dots: b.dots, tup: b.tup, rest: true, notes: [] }));
  }

  private paste(asNew = false) {
    const clip = this.readClip();
    if (!clip) return toast('Nothing copied yet');
    if (this.preview) return;
    const sel = this.selRange();
    // with bars selected, "paste" lands on the first selected bar; "paste as new" goes after the last one
    const at0 = sel ? (asNew ? sel[1].bar : sel[0].bar) : this.cur.bar;
    if (clip.kind === 'bars') {
      const bars = clip.bars!.map((b) => this.fitNotes(b, clip.trackKind));
      const s = this.store.snap();
      if (asNew) {
        const at = at0 + 1;
        const contents = s.tracks.map((_, ti) => (ti === this.track ? bars : undefined));
        this.store.insertBars(at, clip.masters!.map((m) => ({ ...m })), contents);
        this.moveTo(at, 0);
      } else {
        this.store.t(() => {
          const need = at0 + bars.length - s.master.length;
          if (need > 0) this.store.insertBars(s.master.length, clip.masters!.slice(-need).map((m) => ({ ...m })));
          bars.forEach((b, i) => this.store.setBar(this.track, at0 + i, b));
          this.selectBars(at0, at0 + bars.length - 1);
        });
      }
      toast(`Pasted ${bars.length} bar${bars.length > 1 ? 's' : ''}`);
    } else {
      const beats = this.fitNotes(clip.beats!, clip.trackKind);
      if (asNew) {
        const mb = this.master()!;
        this.store.insertBars(this.cur.bar + 1, [{ num: mb.num, den: mb.den }], this.store.snap().tracks.map((_, ti) => (ti === this.track ? [beats] : undefined)));
        this.moveTo(this.cur.bar + 1, 0);
        return;
      }
      // overwrite starting at the cursor, flowing into the next bars
      this.store.t(() => {
        let bi = this.cur.bar, k = this.cur.beat;
        for (const b of beats) {
          const bars = this.bars();
          if (bi >= bars.length) { const m = this.store.snap().master[bars.length - 1]; this.store.insertBars(bars.length, [{ num: m.num, den: m.den }]); }
          const len = this.bars()[bi].length;
          if (k < len) this.store.setBeat(this.track, bi, k, b); else this.store.insertBeat(this.track, bi, k, b);
          k++;
          if (k >= this.bars()[bi].length && k >= len) { bi++; k = 0; }
        }
      });
      toast(`Pasted ${beats.length} beat${beats.length > 1 ? 's' : ''}`);
    }
  }

  private duplicate() {
    const range = this.selRange();
    if (!range || this.selIsWholeBars(range)) {
      const r = range ?? [{ bar: this.cur.bar, beat: 0 }, { bar: this.cur.bar, beat: 0 }];
      const s = this.store.snap();
      const masters = s.master.slice(r[0].bar, r[1].bar + 1).map((m) => ({ num: m.num, den: m.den }));
      const contents = s.tracks.map((t) => t.bars.slice(r[0].bar, r[1].bar + 1).map((b) => clone(b)));
      this.store.insertBars(r[1].bar + 1, masters, contents);
      this.anchor = { bar: r[1].bar + 1, beat: 0 };
      const last = r[1].bar + masters.length;
      this.moveTo(last, (this.bars()[last]?.length ?? 1) - 1, true);
      toast(`Duplicated ${masters.length} bar${masters.length > 1 ? 's' : ''} (all tracks)`);
    } else {
      this.copy();
      this.moveTo(range[1].bar, range[1].beat);
      this.step(1);
      this.paste();
    }
  }

  action(a: Parameters<ToolHost['action']>[0]) {
    if (this.preview && !['copy'].includes(a)) return toast('Previewing a version. Restore it or go back to edit.');
    if (!this.editing && a !== 'copy' && a !== 'comment') return;
    switch (a) {
      case 'riff': return this.saveRiff();
      case 'loop':
        if (!this.selRange()) this.selectBars(this.cur.bar, this.cur.bar);
        if (this.loopOn) this.applyLoop();
        else this.root.querySelector<HTMLButtonElement>('.loop-btn')?.click();
        return;
      case 'copy': return this.copy();
      case 'cut': return this.copy(true);
      case 'paste': return this.paste();
      case 'pasteBars': return this.paste(true);
      case 'duplicate': return this.duplicate();
      case 'insertBeat': {
        const b = this.beat();
        this.store.insertBeat(this.track, this.cur.bar, this.cur.beat + 1, { d: b?.d ?? 8, rest: true, notes: [] });
        return this.moveTo(this.cur.bar, this.cur.beat + 1);
      }
      case 'deleteNote': return this.deleteNote();
      case 'deleteBeat': {
        const range = this.selRange();
        if (range && range[0].bar === range[1].bar) {
          this.store.t(() => { for (let k = range[1].beat; k >= range[0].beat; k--) this.store.deleteBeat(this.track, range[0].bar, k); });
          return this.moveTo(range[0].bar, range[0].beat);
        }
        this.store.deleteBeat(this.track, this.cur.bar, this.cur.beat);
        return this.moveTo(this.cur.bar, this.cur.beat);
      }
      case 'insertBar': case 'appendBar': {
        const mb = this.master() ?? { num: 4, den: 4 };
        const at = a === 'appendBar' ? this.store.snap().master.length : this.cur.bar + 1;
        this.store.insertBars(at, [{ num: mb.num, den: mb.den }]);
        return this.moveTo(at, 0);
      }
      case 'deleteBar': {
        const range = this.selRange();
        const from = range ? range[0].bar : this.cur.bar;
        const to = range ? range[1].bar : this.cur.bar;
        this.store.deleteBars(from, to - from + 1);
        toast(`Deleted ${to - from + 1} bar${to > from ? 's' : ''} (all tracks)`);
        return this.moveTo(from, 0);
      }
      case 'comment': this.openComments(this.store.barKey(this.selRange()?.[0].bar ?? this.cur.bar) ?? null); return;
      case 'fillRests': {
        const range = this.selRange();
        const from = range ? range[0].bar : this.cur.bar, to = range ? range[1].bar : this.cur.bar;
        return this.fillRests(Array.from({ length: to - from + 1 }, (_, i) => from + i));
      }
      case 'undo': this.store.undo.undo(); return;
      case 'redo': this.store.undo.redo(); return;
    }
  }

  // ======================= keyboard =======================
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (document.querySelector('.modal-back')) return;
    // Enter and Space on a button or link reached with the keyboard press that control, not the editor
    // shortcut. After a mouse click on a button, Space still plays and pauses as before.
    if ((e.key === 'Enter' || e.key === ' ') && t?.closest?.('button, a[href], [role=button], summary') && !focusedByPointer()) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const host = this.host();
    const handled = () => { e.preventDefault(); e.stopPropagation(); };

    if (k === ' ' ) { handled(); return this.togglePlay(); }
    if (this.following && !['Shift', 'Control', 'Alt', 'Meta'].includes(k)) this.stopFollowing();
    if (k === '?') { handled(); return this.openDrawer('keys'); }
    if (k === 'Escape') { this.anchor = null; this.fretBuf = ''; this.palette.hide(); this.drawOverlay(); return; }
    if (this.preview) return;
    if (!this.editing && !['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(k)
        && !(mod && ['a', 'c'].includes(k.toLowerCase()))) return;

    if (mod) {
      const lk = k.toLowerCase();
      if (lk === 'z' && !e.shiftKey) { handled(); return this.action('undo'); }
      if ((lk === 'z' && e.shiftKey) || lk === 'y') { handled(); return this.action('redo'); }
      if (lk === 'c') { handled(); return this.action('copy'); }
      if (lk === 'x') { handled(); return this.action('cut'); }
      if (lk === 'v') { handled(); return this.action(e.shiftKey ? 'pasteBars' : 'paste'); }
      if (lk === 'd') { handled(); return this.action('duplicate'); }
      if (lk === 'a') { handled(); this.anchor = { bar: 0, beat: 0 }; const b = this.bars(); this.cur.bar = b.length - 1; this.cur.beat = b[b.length - 1].length - 1; return this.drawOverlay(); }
      if (k === 'Enter') { handled(); return this.action('insertBar'); }
      if (k === 'Delete' || k === 'Backspace') { handled(); return this.action('deleteBar'); }
      if (k === 'ArrowRight') { handled(); const n = Math.min(this.cur.bar + 1, this.bars().length - 1); return this.moveTo(n, 0, e.shiftKey && this.keepAnchor()); }
      if (k === 'ArrowLeft') { handled(); return this.moveTo(Math.max(0, this.cur.bar - (this.cur.beat === 0 ? 1 : 0)), 0, e.shiftKey && this.keepAnchor()); }
      return;
    }
    if (e.altKey) {
      const map: Record<string, number> = { '1': 1, '2': 2, '4': 4, '8': 8, '6': 16, '3': 32, '5': 64 };
      const code = e.code.replace('Digit', '').replace('Numpad', '');
      if (map[code]) { handled(); return host.setDuration(map[code]); }
      return;
    }

    if (k === 'ArrowRight') { handled(); if (e.shiftKey) this.keepAnchor(); return this.step(1, e.shiftKey); }
    if (k === 'ArrowLeft') { handled(); if (e.shiftKey) this.keepAnchor(); return this.step(-1, e.shiftKey); }
    if (k === 'ArrowUp') { handled(); return this.moveString(-1); }
    if (k === 'ArrowDown') { handled(); return this.moveString(1); }
    if (k === 'Home') { handled(); return this.moveTo(this.cur.bar, 0, e.shiftKey && this.keepAnchor()); }
    if (k === 'End') { handled(); return this.moveTo(this.cur.bar, this.bars()[this.cur.bar].length - 1, e.shiftKey && this.keepAnchor()); }
    if (k === 'Delete' || k === 'Backspace') { handled(); return this.action(e.shiftKey ? 'deleteBeat' : 'deleteNote'); }
    if (k === 'Insert' || k === 'Enter') { handled(); return this.action('insertBeat'); }
    if (k === '+' || k === '=') { handled(); return this.nudgeDuration(1); }
    if (k === '-' || k === '_') { handled(); return this.nudgeDuration(-1); }
    if (k === '.') { handled(); return host.toggleBeat('dots', 1); }

    if (this.isDrums()) {
      const row = DRUM_PIECES.findIndex((p) => p.key === k.toLowerCase());
      if (row >= 0) { handled(); return this.toggleDrum(row); }
      if (k.toLowerCase() === 'r') { handled(); return host.toggleRest(); }
      if (k.toLowerCase() === 't') { handled(); return host.toggleBeat('tup', 3); }
      if (k.toLowerCase() === 'a') { handled(); return host.toggleNote('acc'); }
      if (k.toLowerCase() === 'g') { handled(); return host.toggleNote('ghost'); }
      return;
    }

    if (/^[0-9]$/.test(k)) { handled(); return this.typeDigit(k); }
    const letters: Record<string, () => void> = {
      l: () => host.toggleNote('tie'), t: () => host.toggleBeat('tup', 3), r: () => host.toggleRest(),
      a: () => host.toggleNote('acc'), k: () => host.toggleNote('stacc'), g: () => host.toggleNote('ghost'),
      x: () => host.toggleNote('dead'), p: () => host.toggleNote('pm'), i: () => host.toggleNote('lr'),
      h: () => host.toggleNote('h'), s: () => host.toggleNote('sl', 'legato'), b: () => host.toggleNote('bend', 'full'),
      v: () => host.toggleNote('vib'), n: () => host.toggleNote('harm', 'natural'), q: () => host.toggleNote('harm', 'pinch'),
      y: () => host.toggleBeat('tap'),
    };
    const fn = letters[k.toLowerCase()];
    if (fn) { handled(); fn(); }
  };

  /** A fret digit from the keyboard or the phone keypad: two quick digits make 10–30 */
  private typeDigit(k: string) {
    if (this.preview || this.isDrums()) return;
    clearTimeout(this.fretTimer);
    const next = this.fretBuf + k;
    this.fretBuf = next.length > 2 || parseInt(next, 10) > 30 ? k : next;
    this.enterFret(parseInt(this.fretBuf, 10));
    this.fretTimer = window.setTimeout(() => { this.fretBuf = ''; this.drawOverlay(); }, 700);
  }

  private moveString(dir: 1 | -1) {
    this.cur.string = Math.max(1, Math.min(this.strings(), this.cur.string + dir));
    this.fretBuf = '';
    this.sync.setCursor(this.track, this.cur.bar, this.cur.beat, this.cur.string);
    this.drawOverlay();
  }

  // ======================= phone keypad (under 640 px only, see style.css) =======================
  private keypad!: HTMLDivElement;
  private keypadKind = '';
  private buildKeypad(): HTMLDivElement {
    const el = h('div', { class: 'keypad', role: 'toolbar', 'aria-label': 'Fret keypad' });
    // taps must not take focus (that would scroll the page or open the phone keyboard)
    el.addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); });
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    el.classList.toggle('closed', !keypadOpen());
    return el;
  }
  /** Show or hide the phone keypad (☰ menu → Fret keypad); remembered */
  private setKeypad(v: boolean) {
    this.keypad?.classList.toggle('closed', !v);
    this.root?.classList.toggle('keypad-on', this.editing && v);
    saveKeypadOpen(v);
  }
  private renderKeypad() {
    const el = this.keypad;
    if (!el) return;
    const drums = this.isDrums();
    const kind = drums ? 'drums' : 'frets';
    const playing = this.api?.playerState === alphaTab.synth.PlayerState.Playing;
    if (kind === this.keypadKind) { const pb = el.querySelector('.kp-play'); if (pb) pb.textContent = playing ? '❚❚' : '▶'; return; }
    this.keypadKind = kind;
    el.innerHTML = '';
    const key = (label: string, aria: string, fn: () => void, cls = '') => h('button', { class: 'kp ' + cls, 'aria-label': aria, onclick: fn }, label);
    const setOpen = (v: boolean) => this.setKeypad(v);
    const top = drums
      ? DRUM_PIECES.slice(0, 5).map((p, i) => key(p.name.replace('Hi-hat ', 'HH ').replace(' tom', ''), p.name, () => this.toggleDrum(i), 'kp-drum'))
      : ['1', '2', '3', '4', '5'].map((d) => key(d, 'Fret ' + d, () => this.typeDigit(d), 'kp-num'));
    const mid = drums
      ? DRUM_PIECES.slice(5, 10).map((p, i) => key(p.name.replace('Pedal hi-hat', 'Pedal').replace(' tom', ''), p.name, () => this.toggleDrum(i + 5), 'kp-drum'))
      : ['6', '7', '8', '9', '0'].map((d) => key(d, 'Fret ' + d, () => this.typeDigit(d), 'kp-num'));
    el.append(
      h('div', { class: 'kp-row' }, ...top, drums ? key('𝄽', 'Rest', () => this.host().toggleRest()) : key('↑', 'String up', () => this.moveString(-1))),
      h('div', { class: 'kp-row' }, ...mid, drums ? key('+', 'Insert beat', () => this.action('insertBeat')) : key('↓', 'String down', () => this.moveString(1))),
      h('div', { class: 'kp-row' },
        key(playing ? '❚❚' : '▶', 'Play or pause', () => void this.togglePlay(), 'kp-play'),
        key('■', 'Stop', () => this.api?.stop()),
        key('←', 'Previous beat', () => this.step(-1)),
        key('→', 'Next beat', () => this.step(1)),
        key('⌫', 'Delete note', () => this.action('deleteNote')),
        drums ? key('↶', 'Undo', () => this.action('undo')) : key('𝄽', 'Rest', () => this.host().toggleRest()),
        key('⌄', 'Hide keypad', () => setOpen(false), 'kp-hide')),
    );
    this.root?.classList.toggle('keypad-on', this.editing && !el.classList.contains('closed'));
  }

  private keepAnchor() {
    if (!this.anchor) this.anchor = { bar: this.cur.bar, beat: this.cur.beat };
    return true;
  }

  private nudgeDuration(dir: 1 | -1) {
    const b = this.beat();
    if (!b) return;
    const i = DURATIONS.indexOf(b.d);
    const ni = Math.max(0, Math.min(DURATIONS.length - 1, i + dir));
    this.host().setDuration(DURATIONS[ni]);
  }

  // ======================= mouse =======================
  /** Which bar is under a point (works above and below the staff too) */
  private barAt(x: number, y: number): number | null {
    const lookup = this.api?.renderer?.boundsLookup;
    if (!lookup?.staffSystems.length) return null;
    let sys = lookup.staffSystems[0], bestD = Infinity;
    for (const s of lookup.staffSystems) {
      const r = s.realBounds;
      const d = y < r.y ? r.y - y : y > r.y + r.h ? y - (r.y + r.h) : 0;
      if (d < bestD) { bestD = d; sys = s; }
    }
    if (!sys.bars.length) return null;
    for (const mb of sys.bars) { const r = mb.realBounds; if (x >= r.x && x <= r.x + r.w) return mb.index; }
    return x < sys.bars[0].realBounds.x ? sys.bars[0].index : sys.bars[sys.bars.length - 1].index;
  }

  private selectBars(a: number, b: number) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    this.anchor = { bar: lo, beat: 0 };
    this.cur.bar = hi;
    this.cur.beat = Math.max(0, (this.bars()[hi]?.length ?? 1) - 1);
    this.fretBuf = '';
    this.sync.setCursor(this.track, this.cur.bar, this.cur.beat, this.cur.string);
    this.drawOverlay();
    queueMicrotask(() => this.pickyNudge());
  }

  private onNoteMenu = (e: MouseEvent) => {
    if (!this.editing || this.preview || (e.target as Element).closest('button')) return;
    const lookup = this.api?.renderer?.boundsLookup;
    if (!lookup) return;
    const r = this.atEl.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const beat = lookup.getBeatAtPos(x, y);
    const note = beat && lookup.getNoteAtPos(beat, x, y);
    if (!beat || !note) return;
    e.preventDefault();
    const ti = beat.voice.bar.staff.track.index;
    if (ti !== this.track) this.selectTrack(ti);
    if (!this.isDrums()) this.cur.string = this.strings() - note.string + 1;
    this.palette.show();
    this.moveTo(beat.voice.bar.index, beat.index);
  };

  private onScoreMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    this.palette.hide();
    this.stopFollowing();
    const lookup = this.api?.renderer?.boundsLookup;
    if (!lookup) return;
    const r = this.atEl.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const beat = lookup.getBeatAtPos(x, y);
    const tr = this.store.snap().tracks[this.track];
    // above or below the tab lines: select whole bars, drag to select more
    let barMode = !beat;
    let bb = beat ? lookup.findBeat(beat) : null;
    if (beat && bb && tr && tr.kind !== 'drums' && beat.voice.bar.staff.track.index === this.track) {
      const strings = tr.tuning.length, sp = this.lineSpacing();
      const top = this.stringY(bb, 1, strings), bottom = this.stringY(bb, strings, strings);
      if (y < top - sp * 0.9 || y > bottom + sp * 0.9) barMode = true;
    } else if (beat && bb && tr?.kind === 'drums') {
      const rb = bb.barBounds.realBounds;
      if (y < rb.y + 6 || y > rb.y + rb.h - 6) barMode = true;
    }
    if (barMode) {
      const b0 = this.barAt(x, y);
      if (b0 === null) return;
      if (e.shiftKey && this.anchor) this.selectBars(this.anchor.bar, b0); else this.selectBars(b0, b0);
      const startBar = e.shiftKey && this.anchor ? this.anchor.bar : b0;
      const move = (ev: MouseEvent) => {
        const b2 = this.barAt(ev.clientX - r.left, ev.clientY - r.top);
        if (b2 !== null) this.selectBars(startBar, b2);
      };
      const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
      e.preventDefault();
      return;
    }
    if (!beat) return;
    const ti = beat.voice.bar.staff.track.index;
    if (ti !== this.track) { this.selectTrack(ti); }
    const bi = beat.voice.bar.index, k = beat.index;
    bb = lookup.findBeat(beat);
    const tr2 = this.store.snap().tracks[this.track];
    if (bb && tr2 && tr2.kind !== 'drums') {
      const strings = tr2.tuning.length;
      let best = 1, bestD = Infinity;
      for (let s = 1; s <= strings; s++) {
        const d = Math.abs(this.stringY(bb, s, strings) - y);
        if (d < bestD) { bestD = d; best = s; }
      }
      this.cur.string = best;
    }
    if (e.shiftKey) this.keepAnchor(); else this.anchor = { bar: bi, beat: k };
    this.moveTo(bi, k, true);
    if (!e.shiftKey) this.anchor = null;
    if (this.playerReady) {
      const ab = this.atBeat(this.track, bi, k);
      if (ab) this.api.tickPosition = ab.absolutePlaybackStart;
    }
    const move = (ev: MouseEvent) => {
      const b2 = lookup.getBeatAtPos(ev.clientX - r.left, ev.clientY - r.top);
      if (!b2 || b2.voice.bar.staff.track.index !== this.track) return;
      if (!this.anchor) this.anchor = { bar: bi, beat: k };
      if (b2.voice.bar.index !== this.cur.bar || b2.index !== this.cur.beat) this.moveTo(b2.voice.bar.index, b2.index, true);
    };
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); if (this.anchor && this.anchor.bar === this.cur.bar && this.anchor.beat === this.cur.beat) { this.anchor = null; this.drawOverlay(); } };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    this.drawOverlay();
  };

  private updatePalette() {
    this.palette.update({ beat: this.beat(), note: this.noteAtCursor() ?? (this.isDrums() ? this.beat()?.notes[0] ?? null : null), master: this.master(), drums: this.isDrums(), barNote: this.bars()[this.cur.bar]?.[0]?.txt } as ToolCtx);
  }

  // ======================= playback =======================
  /** Another app, a call or the system took the sound: pause where we are instead of fighting over it */
  private onInterrupted() {
    if (this.destroyed || this.api?.playerState !== alphaTab.synth.PlayerState.Playing) return;
    this.api.pause();
    toast('Another app took over the sound. Press Play to carry on from here.', 4500);
  }

  async togglePlay() {
    if (this.starting) return;
    this.starting = true;
    try { await this.startOrPause(); } finally { this.starting = false; }
  }
  private async startOrPause() {
    markPerf('play pressed');
    if (!this.playerReady) return toast('Loading… try again in a second');
    const playing = this.api.playerState === alphaTab.synth.PlayerState.Playing;
    if (!playing && !this.recording) {
      // synchronous, inside the tap, before any await (iOS silent switch + autoplay rules)
      if (this.studio && !(await audioReady(this.studio.ctx, unlockAudio(this.studio.ctx)))) return toast('Could not start the sound. If another app is playing, pause it, then press Play again.', 5000);
      if (this.studioDirty) { clearTimeout(this.studioTimer); this.studioReady = this.studioReady.then(() => this.syncStudio()); }
      // resolves when the first seconds of every track are rendered (the rest follows in the background); no stand-in sound meanwhile
      await this.studioReady;
      if (this.studioDirty) return; // syncStudio already showed the preparation error
    }
    this.api.playPause();
  }
  private updateTransport() {
    const playing = this.api?.playerState === alphaTab.synth.PlayerState.Playing;
    this.awake.set(playing);
    // a moment after stopping (the last notes ring out first) the phone's sound is free for other apps again
    clearTimeout(this.releaseTimer);
    if (!playing) this.releaseTimer = window.setTimeout(() => { if (!this.starting && !this.studio?.sounding && this.api?.playerState !== alphaTab.synth.PlayerState.Playing) releaseAudio(this.studio?.ctx); }, 3000);
    if (this.playBtn) { this.playBtn.textContent = playing ? '❚❚' : '▶'; this.playBtn.title = playing ? 'Pause (Space)' : 'Play (Space)'; }
    this.renderKeypad();
  }
  /** Loop the selection (or the whole song). `fresh` false: the score was redrawn, keep looping the same bars. */
  private applyLoop(fresh = true) {
    this.passes.reset();
    if (fresh) {
      const r = this.selRange();
      // whole bars stay whole on every instrument, however many beats the bar has there
      this.loopRange = r && this.selIsWholeBars(r) ? [r[0], { bar: r[1].bar, beat: Infinity }] : r && [{ ...r[0] }, { ...r[1] }];
    }
    if (!this.api?.score) return;
    const range = this.loopRange;
    if (!this.loopOn || !range) { this.api.playbackRange = null; this.api.isLooping = this.loopOn; return; }
    const r = range;
    const a = this.atBeat(this.track, r[0].bar, r[0].beat);
    const b = this.atBeat(this.track, r[1].bar, r[1].beat);
    if (!a || !b) return;
    this.api.playbackRange = { startTick: a.absolutePlaybackStart, endTick: b.absolutePlaybackStart + b.playbackDuration } as any;
    this.api.isLooping = true;
    if (fresh) this.api.tickPosition = a.absolutePlaybackStart;
  }

  /** Speed trainer: every finished pass of the loop goes a little faster, up to full speed */
  private trainerTick(tick: number, songEnd: number) {
    if (!this.trainer || !this.loopOn || this.api.playerState !== alphaTab.synth.PlayerState.Playing) return;
    const r = this.api.playbackRange;
    if (!this.passes.tick(tick, r?.startTick ?? 0, r?.endTick ?? songEnd)) return;
    this.trainer.pass++;
    const next = nextSpeed(this.speedNow, this.trainer.step);
    if (next !== this.speedNow) { this.setSpeed(next); toast(next >= 100 ? 'Full speed!' : `Pass ${this.trainer.pass}: ${next}%`, 1500); }
    this.onTrainer();
  }

  // ======================= instruments and sections above the tab =======================
  private renderStrip() {
    if (!this.strip) return;
    const s = this.store.snap();
    const sections = sectionList(s.master);
    const key = JSON.stringify([sections, s.tracks.map((t) => [t.id, t.name])]) + this.track;
    if (key !== this.stripKey) {
      this.stripKey = key;
      if (s.tracks.length > 1) renderReaderTracks(this.stripTracks, s.tracks, this.track, (i) => this.selectTrack(i)); else this.stripTracks.replaceChildren();
      this.stripSections.replaceChildren(...sections.map((x) => this.sectionButton(x)));
      this.strip.hidden = s.tracks.length < 2 && !sections.length;
    }
    this.stripSections.querySelectorAll<HTMLElement>('.strip-section').forEach((b, i) => {
      const x = sections[i], looping = this.loopOn && this.loopSection === x.from;
      b.classList.toggle('here', this.cur.bar >= x.from && this.cur.bar <= x.to);
      b.classList.toggle('looping', looping);
      b.setAttribute('aria-pressed', String(looping));
    });
  }

  /** Tap: go there (or stop its loop). Hold, or right-click: loop it. */
  private sectionButton(x: Section): HTMLElement {
    let timer = 0, held = false;
    const loop = () => {
      this.stopFollowing();
      this.selectBars(x.from, x.to);
      this.setLoop(true);
      this.loopSection = x.from;
      this.renderStrip();
      toast(`Looping ${x.name}. Tap it again to stop.`);
    };
    const go = () => {
      if (this.loopOn && this.loopSection === x.from) { this.setLoop(false); this.anchor = null; this.drawOverlay(); return; }
      if (this.loopOn) this.setLoop(false);
      this.stopFollowing();
      this.moveTo(x.from, 0);
      const b = this.atBeat(this.track, x.from, 0);
      if (b && this.playerReady) this.api.tickPosition = b.absolutePlaybackStart;
    };
    const stop = () => clearTimeout(timer);
    return h('button', {
      class: 'strip-section', title: `Bars ${x.from + 1}–${x.to + 1}. Click to go there, hold or right-click to loop it.`,
      onpointerdown: (e: PointerEvent) => { held = false; stop(); if (e.button === 0) timer = window.setTimeout(() => { held = true; loop(); }, 450); },
      onpointerup: stop, onpointerleave: stop, onpointercancel: stop,
      oncontextmenu: (e: Event) => { e.preventDefault(); stop(); if (!held) { held = true; loop(); } },
      onclick: () => { if (held) { held = false; return; } go(); },
    }, x.name);
  }

  private updateUndo = () => {
    if (!this.undoBtn) return;
    this.undoBtn.disabled = !this.store.undo.undoStack.length;
    this.redoBtn.disabled = !this.store.undo.redoStack.length;
  };

  /** Phones: a long title gets smaller text before it gets cut off */
  private fitTitle = () => {
    const t = this.titleInput;
    t.style.fontSize = '';
    if (!window.matchMedia('(max-width: 640px)').matches) return;
    for (let px = 15; px >= 11 && t.scrollWidth > t.clientWidth; px--) t.style.fontSize = px + 'px';
  };

  private mixFor(id: string) {
    let m = this.mix.get(id);
    if (!m) { m = { mute: false, solo: false, vol: 1 }; this.mix.set(id, m); }
    return m;
  }
  private applyMixer() {
    const score = this.api?.score;
    if (!score) return;
    const tracks = this.store.snap().tracks;
    const anySolo = tracks.some((t) => this.mixFor(t.id).solo);
    tracks.forEach((t) => {
      const m = this.mixFor(t.id);
      this.studio?.setMix(t.id, m.mute, m.solo, anySolo, m.vol);
      this.studio?.setTrackTone(t.id, t.tone);
    });
    void score;
  }

  selectTrack(i: number) {
    this.track = i;
    this.anchor = null;
    this.clampCursor();
    this.sync.setCursor(this.track, this.cur.bar, this.cur.beat, this.cur.string);
    this.renderSide();
    this.scheduleRender(0);
  }

  // ======================= versions (src/versions.ts) =======================
  /** Show an old version in the tab (read-only), or go back to the current song with null */
  private setPreview(snap: SongSnap | null) {
    this.preview = snap;
    if (snap) this.palette.hide();
    this.root.classList.toggle('previewing', !!snap || !!this.cmp);
    this.lastTex = '';
    this.scheduleRender(0);
  }

  private async rename() {
    const n = await promptText('Your name (shown to your bandmates)', this.userName);
    if (!n || !n.trim() || n.trim() === this.userName) return;
    const r = await fetch('/api/auth/rename', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: n.trim() }) });
    if (!r.ok) return toast('Could not change your name');
    const d = await r.json();
    this.userName = d.user;
    if (d.token) (await import('./auth-fetch')).setToken(d.token);
    localStorage.setItem('bts-name', this.userName);
    this.sync.color = colorFor(this.userName);
    this.root.style.setProperty('--me', this.sync.color);
    this.renderPeers(this.sync.peers);
    toast(`You're now ${this.userName}`);
  }

  // ======================= UI =======================
  private setStatus(s: 'online' | 'offline' | 'saving') {
    if (!this.statusEl) return;
    this.statusEl.className = 'status ' + s;
    this.statusEl.textContent = s === 'online' ? 'Saved' : s === 'saving' ? 'Saving…' : 'Offline – will retry';
  }

  private renderPeers(peers: Presence[]) {
    // the list redraws every second: keep keyboard focus on the same avatar
    const focused = (document.activeElement as HTMLElement | null)?.closest?.('.peers .avatar') as HTMLElement | null;
    const keep = focused && this.peersEl.contains(focused) ? focused.dataset.who : null;
    this.peersEl.innerHTML = '';
    this.peersEl.append(h('button', { class: 'avatar me', 'data-who': '@me', style: { background: this.sync.color }, title: `You (${this.userName}) – click to change your name`, 'aria-label': `You (${this.userName}). Change your name`, onclick: () => this.rename() }, initials(this.userName)));
    // one avatar per person, even with the song open on two devices: the most recently active one
    const byName = new Map<string, Presence>();
    for (const p of peers) { if (p.name === this.userName) continue; const o = byName.get(p.name); if (!o || (p.idle ?? 0) < (o.idle ?? 0)) byName.set(p.name, p); }
    const AWAY = AWAY_SECONDS;
    const people = [...byName.values()].sort((a, b) => (a.idle ?? 0) - (b.idle ?? 0));
    for (const p of people) {
      const away = (p.idle ?? 0) > AWAY;
      const where = `${this.store.snap().tracks[p.track]?.name ?? ''}, bar ${p.bar + 1}`;
      const mins = Math.max(1, Math.round((p.idle ?? 0) / 60));
      const following = this.following === p.name;
      const label = away ? `${p.name} – away for ${mins} min (last at ${where})` : `${p.name} – ${where}${following ? ' – you are following' : ' – click to follow'}`;
      this.peersEl.append(h('button', {
        class: 'avatar' + (away ? ' away' : '') + (following ? ' following' : ''), 'data-who': p.name, style: { background: p.color }, title: label,
        'aria-label': away ? `${label}. Go there` : `${label}`, 'aria-pressed': String(following),
        onclick: () => { if (away) { this.jumpTo(p); return; } if (following) this.stopFollowing(); else this.follow(p); },
      }, initials(p.name)));
    }
    const here = people.filter((p) => (p.idle ?? 0) <= AWAY).map((p) => p.name);
    const away = people.filter((p) => (p.idle ?? 0) > AWAY).map((p) => p.name);
    const text = here.length ? `${here.join(', ')} editing with you` : away.length ? `${away.join(', ')} ${away.length > 1 ? 'are' : 'is'} away` : 'Only you here';
    this.peersEl.append(h('span', { class: 'who peers-text' }, text));
    if (keep) (this.peersEl.querySelector(`[data-who="${CSS.escape(keep)}"]`) as HTMLElement | null)?.focus();
    // following: go where they are; stop when they leave or step away
    if (this.following) {
      const p = byName.get(this.following);
      if (!p || (p.idle ?? 0) > AWAY) { const n = this.following; this.stopFollowing(); toast(p ? `${n} stepped away. Stopped following.` : `${n} left the song. Stopped following.`); }
      else if (p.track !== this.track || p.bar !== this.cur.bar || p.beat !== this.cur.beat) this.jumpTo(p);
    }
    this.drawOverlay();
  }

  // ======================= follow a bandmate (#12) =======================
  private following: string | null = null;
  private followBar: HTMLElement | null = null;
  private jumpTo(p: Presence) {
    if (p.track !== this.track && p.track < this.store.snap().tracks.length) this.selectTrack(p.track);
    this.moveTo(p.bar, p.beat);
  }
  private follow(p: Presence) {
    this.following = p.name;
    this.jumpTo(p);
    this.followBar?.remove();
    this.followBar = h('div', { class: 'follow-bar', role: 'status' }, h('span', null, `👁 Following ${p.name}`),
      h('button', { onclick: () => this.stopFollowing() }, 'Stop'));
    this.root.append(this.followBar);
    this.renderPeers(this.sync.peers);
  }
  private stopFollowing() {
    if (!this.following) return;
    this.following = null;
    this.followBar?.remove(); this.followBar = null;
    this.renderPeers(this.sync.peers);
  }

  // ======================= Picky (AI helper) =======================
  private pickyFocus() {
    const r = this.selRange();
    const n = this.store.snap().master.length;
    const from = r ? r[0].bar : this.cur.bar;
    const to = r ? r[1].bar : Math.min(n - 1, this.cur.bar + 3);
    return { from, to: Math.min(to, from + 15) };
  }
  private pickyHost() {
    const self = this;
    const sectionOf = (i: number) => this.sectionAt(i);
    return {
      songId: this.songId,
      focusLabel() {
        const { from, to } = self.pickyFocus();
        const sec = sectionOf(from);
        return `${from === to ? `bar ${from + 1}` : `bars ${from + 1}–${to + 1}`}${sec ? ` (${sec})` : ''} on ${self.tr()?.name ?? 'this track'}`;
      },
      quick() {
        const tr = self.tr();
        const sec = (sectionOf(self.cur.bar) ?? '').toLowerCase();
        const out: { label: string; ask: string }[] = [];
        if (tr?.kind === 'drums') out.push({ label: '🥁 Drum fill', ask: 'Write a drum fill for the last bar in focus that leads into the next section.' }, { label: 'Groove variation', ask: 'Give a variation of this drum groove that keeps the feel.' });
        else {
          if (/breakdown/.test(sec)) out.push({ label: '🤘 Heavier', ask: 'Make this breakdown heavier.' });
          else out.push({ label: '🤘 Heavier', ask: 'Make these bars heavier without losing the riff.' });
          if (/chorus/.test(sec)) out.push({ label: 'Bigger chorus', ask: 'Make this chorus bigger and catchier.' });
          out.push({ label: tr?.kind === 'bass' ? 'Better bass line' : 'Bass line for this', ask: tr?.kind === 'bass' ? 'Improve this bass line so it locks with the guitars and drums.' : 'Write a bass line for these bars on the bass track (or tell me to add one).' });
          out.push({ label: 'Variation', ask: 'Give a variation of this riff for the next time it comes around.' });
        }
        out.push({ label: '🎤 Simpler live version', ask: 'Make a simpler stage version of these bars that is easier to play live but still recognisable.' },
          { label: '✨ In our style', ask: 'Suggest an idea for these bars in the style of our other songs.' });
        return out;
      },
      async context(withStyle: boolean) {
        const s = self.store.snap();
        const { from, to } = self.pickyFocus();
        const ctx: any = {
          title: s.title, tempo: s.tempo,
          sections: s.master.map((m, i) => (m.section ? { bar: i, name: m.section } : null)).filter(Boolean),
          tracks: s.tracks.map((t, i) => ({ index: i, name: t.name, kind: t.kind, tuning: t.kind === 'drums' ? undefined : t.tuning })),
          focus: { track: self.track, from, to, timeSignatures: s.master.slice(from, to + 1).map((m) => `${m.num}/${m.den}`), bars: s.tracks[self.track].bars.slice(from, to + 1),
            otherTracks: s.tracks.map((t, i) => (i === self.track ? null : { track: i, kind: t.kind, bars: t.bars.slice(from, to + 1) })).filter(Boolean) },
          barCount: s.master.length,
        };
        if (withStyle) ctx.ourOtherSongs = await self.styleDigest();
        return ctx;
      },
      check: (a: PickyAction) => this.checkPicky(a),
      preview: (a: PickyAction) => { const snap = clone(this.store.snap()); this.applyPickyTo(snap, a); this.setPreview(snap); },
      endPreview: () => this.setPreview(null),
      apply: (a: PickyAction) => this.applyPicky(a),
    };
  }
  /** A short summary of the band's other songs, so Picky can suggest ideas "in the style of us" */
  private styleCache: any[] | null = null;
  private async styleDigest() {
    if (this.styleCache) return this.styleCache;
    try {
      const { songs } = await (await fetch('/api/songs')).json();
      const others = (songs as SongMeta[]).filter((m) => m.id !== this.songId && !m.branchOf).slice(0, 3);
      const snaps = await Promise.all(others.map((m) => loadSnapshot(m.id).catch(() => null)));
      this.styleCache = snaps.filter(Boolean).map((sn) => {
        const s = sn!;
        return { title: s.title, tempo: s.tempo,
          tracks: s.tracks.map((t) => ({ kind: t.kind, tuning: t.kind === 'drums' ? undefined : t.tuning, firstBars: t.bars.slice(0, 4) })) };
      });
    } catch { this.styleCache = []; }
    return this.styleCache;
  }
  private checkPicky(a: PickyAction): PickyAction | string {
    const s = this.store.snap();
    if (!a || typeof a !== 'object') return 'not a suggestion';
    const label = String(a.label ?? 'Suggestion').slice(0, 80), why = a.why ? String(a.why).slice(0, 200) : undefined;
    if (a.type === 'setTempo') { const bpm = Math.round(Number(a.bpm)); return bpm >= 30 && bpm <= 320 ? { type: 'setTempo', label, why, bpm } : 'tempo out of range'; }
    if (a.type === 'setSection') { const bar = Number(a.bar); return Number.isInteger(bar) && bar >= 0 && bar < s.master.length && a.name ? { type: 'setSection', label, why, bar, name: String(a.name).slice(0, 40) } : 'no such bar'; }
    if (a.type !== 'replaceBars' && a.type !== 'insertBars') return 'unknown kind of change';
    const ti = Number(a.track);
    const t = s.tracks[ti];
    if (!t) return 'no such track';
    const strings = t.kind === 'drums' ? 10 : t.tuning.length;
    if (a.type === 'replaceBars') {
      const from = Number(a.from);
      if (!Number.isInteger(from) || from < 0 || from >= s.master.length) return 'no such bar';
      const sigs = s.master.slice(from).map((m) => ({ num: m.num, den: m.den }));
      const bars = cleanBars(a.bars, strings, t.kind === 'drums', sigs);
      return typeof bars === 'string' ? bars : { type: 'replaceBars', label, why, track: ti, from, bars };
    }
    const after = Number(a.after);
    if (!Number.isInteger(after) || after < -1 || after >= s.master.length) return 'no such bar';
    const num = a.num === undefined ? s.master[Math.max(0, after)]?.num ?? 4 : Number(a.num);
    const den = a.den === undefined ? s.master[Math.max(0, after)]?.den ?? 4 : Number(a.den);
    if (!Number.isInteger(num) || num < 1 || num > 32 || ![1, 2, 4, 8, 16, 32].includes(den)) return 'that time signature isn\'t possible';
    const bars = cleanBars(a.bars, strings, t.kind === 'drums', [{ num, den }]);
    return typeof bars === 'string' ? bars : { type: 'insertBars', label, why, track: ti, after, num, den, bars };
  }
  /** The same change on a plain copy of the song (for preview) */
  private applyPickyTo(s: SongSnap, a: PickyAction) {
    if (a.type === 'setTempo') s.tempo = a.bpm!;
    if (a.type === 'setSection') s.master[a.bar!].section = a.name;
    if (a.type === 'replaceBars') a.bars!.forEach((b, i) => {
      const bi = a.from! + i;
      if (bi >= s.master.length) { const m = s.master[s.master.length - 1]; s.master.push({ num: m.num, den: m.den }); s.tracks.forEach((t) => t.bars.push(emptyBarBeats(m.num, m.den))); }
      s.tracks[a.track!].bars[bi] = clone(b);
    });
    if (a.type === 'insertBars') {
      const at = a.after! + 1;
      s.master.splice(at, 0, ...a.bars!.map(() => ({ num: a.num!, den: a.den! })));
      s.tracks.forEach((t, ti) => t.bars.splice(at, 0, ...a.bars!.map((b) => (ti === a.track ? clone(b) : emptyBarBeats(a.num!, a.den!)))));
    }
  }
  private applyPicky(a: PickyAction) {
    if (this.preview) this.setPreview(null);
    if (a.type === 'setTempo') { this.store.setMeta('tempo', a.bpm); return; }
    if (a.type === 'setSection') { this.store.setMaster(a.bar!, { section: a.name }); return; }
    if (a.type === 'replaceBars') {
      this.store.t(() => {
        const need = a.from! + a.bars!.length - this.store.snap().master.length;
        if (need > 0) { const m = this.store.snap().master[this.store.snap().master.length - 1]; this.store.insertBars(this.store.snap().master.length, Array.from({ length: need }, () => ({ num: m.num, den: m.den }))); }
        a.bars!.forEach((b, i) => this.store.setBar(a.track!, a.from! + i, b));
      });
      if (a.track !== this.track) this.selectTrack(a.track!);
      this.selectBars(a.from!, a.from! + a.bars!.length - 1);
      return;
    }
    const at = a.after! + 1;
    this.store.insertBars(at, a.bars!.map(() => ({ num: a.num!, den: a.den! })), this.store.snap().tracks.map((_, ti) => (ti === a.track ? a.bars : undefined)));
    if (a.track !== this.track) this.selectTrack(a.track!);
    this.selectBars(at, at + a.bars!.length - 1);
  }
  /** Picky pops up when it can help with where you are (once per topic per visit; you can turn it off) */
  private pickyNudge() {
    if (!this.editing || this.preview || this.destroyed) return;
    const tr = this.tr();
    if (!tr) return;
    const sec = this.sectionAt(this.cur.bar);
    const lc = (sec ?? '').toLowerCase();
    const r = this.selRange();
    if (r && this.selIsWholeBars(r) && r[1].bar > r[0].bar) {
      return picky().nudge('sel', `Want some ideas for bars ${r[0].bar + 1}–${r[1].bar + 1}? I can make them heavier, write a bass line or a fill.`, { label: 'Show me ideas', ask: `Give me two ideas for bars ${r[0].bar + 1}–${r[1].bar + 1}.` });
    }
    if (/breakdown/.test(lc)) return picky().nudge('breakdown', 'Want some help making this breakdown heavier?', { label: '🤘 Make it heavier', ask: 'Make this breakdown heavier.' });
    if (/chorus/.test(lc)) return picky().nudge('chorus', 'This is the chorus. Want ideas to make it hit harder?', { label: 'Bigger chorus', ask: 'Make this chorus bigger and catchier.' });
    if (/solo/.test(lc)) return picky().nudge('solo', 'Solo section! Want a few phrases that fit these chords?', { label: 'Solo ideas', ask: 'Write a short solo phrase for these bars that fits the chords.' });
    if (/bridge/.test(lc)) return picky().nudge('bridge', 'Bridges are for contrast. Want a version that changes the feel?', { label: 'Bridge ideas', ask: 'Suggest a bridge idea for these bars that contrasts with the rest of the song.' });
    if (/intro/.test(lc)) return picky().nudge('intro', 'Want an intro hook that sets up the main riff?', { label: 'Intro hook', ask: 'Write an intro hook for these bars that sets up the main riff.' });
  }

  // ======================= branches =======================
  private cmp: { other: SongSnap; label: string; side: 'A' | 'B'; diff: number[]; tid?: string } | null = null;
  private showBranchTag() {
    if (!this.meta.branchOf) return;
    const tag = h('button', { class: 'branch-tag', title: 'This is a branch. Open Branches to compare or merge it.', onclick: () => { if (this.drawerTab === 'branches' && !this.drawer.classList.contains('hidden')) void this.renderBranchesTab(); else this.openDrawer('branches'); } }, `🌿 ${this.meta.branchName ?? 'Branch'}`);
    const tr = this.root.querySelector('.transport');
    tr?.insertBefore(tag, tr.querySelector('.spacer'));
  }
  private async renderBranchesTab() {
    await renderBranches(this.drawer, {
      songId: this.songId, meta: this.meta, drawerHead: (t) => this.drawerHead(t), snap: () => this.store.snap(),
      loadSnapshot: (id) => loadSnapshot(id),
      open: (id) => { location.hash = `#/song/${id}`; },
      settle: () => this.settle(),
      create: async (name) => {
        // let unsent edits reach the server first, so the branch copies the song as you see it
        if (!(await this.settle())) { toast("Your latest edits haven't reached the server yet. Check the connection and try again."); return; }
        const root = this.meta.branchOf ?? this.songId;
        const title = `${(this.meta.branchOf ? this.meta.title.split(' · ')[0] : this.store.snap().title) || 'Song'} · ${name}`;
        const r = await fetch('/api/songs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, branchOf: root, branchName: name, base: baseOf(this.store.snap()) }) });
        if (!r.ok) { toast("Couldn't make the branch"); return; }
        const m = await r.json();
        sessionStorage.setItem('bts-seed-' + m.id, 'copy:' + this.songId);
        toast(`Branch "${name}" made. You're on it now.`);
        location.hash = `#/song/${m.id}`;
      },
      compare: async (id, label) => {
        let other: SongSnap;
        try { other = await loadSnapshot(id); } catch { toast("Couldn't load it"); return; }
        this.startCompare(other, label);
      },
      merge: (req) => {
        const full: MergeRequest = { ...req, into: this.meta.branchOf!, from: this.songId, name: this.meta.branchName ?? 'branch', at: Date.now() };
        try { sessionStorage.setItem('bts-merge', JSON.stringify(full)); } catch { toast("Couldn't start the merge"); return; }
        location.hash = `#/song/${this.meta.branchOf}`;
      },
    });
  }
  private startCompare(other: SongSnap, label: string) {
    const mine = this.store.snap();
    const tid = mine.tracks[this.track]?.id;
    this.cmp = { other, label, side: 'A', diff: tid ? [...changedOnTrack(mine, other, tid)] : [], tid };
    this.setPreview(null);
    const banner = $('.preview-banner', this.root)!;
    const here = this.meta.branchOf ? `"${this.meta.branchName}"` : 'Main song';
    const a = h('button', { class: 'cmp-side on', 'aria-pressed': 'true', onclick: () => side('A') }, `A: ${here}`);
    const b = h('button', { class: 'cmp-side', 'aria-pressed': 'false', onclick: () => side('B') }, `B: ${label}`);
    const side = (x: 'A' | 'B') => {
      if (!this.cmp) return;
      this.cmp.side = x;
      a.classList.toggle('on', x === 'A'); b.classList.toggle('on', x === 'B');
      a.setAttribute('aria-pressed', String(x === 'A')); b.setAttribute('aria-pressed', String(x === 'B'));
      this.setPreview(x === 'B' ? this.cmp.other : null);
      this.root.classList.add('comparing');
    };
    banner.innerHTML = '';
    banner.append(h('span', null, `⇄ Comparing · ${this.cmp.diff.length} bar${this.cmp.diff.length === 1 ? '' : 's'} differ on this track (outlined). Switch while it plays:`), a, b,
      h('button', { onclick: () => this.stopCompare() }, 'Stop comparing'));
    this.root.classList.add('previewing', 'comparing');
    this.drawOverlay();
    toast('A/B compare: press Play, then switch between A and B');
  }
  private stopCompare() {
    this.cmp = null;
    this.root.classList.remove('comparing');
    this.setPreview(null);
  }
  /** Wait (up to 4 s) for this device's edits to reach the server */
  private async settle() {
    for (let i = 0; i < 40 && this.sync.unsent; i++) await new Promise((r) => setTimeout(r, 100));
    return !this.sync.unsent;
  }
  /** Back in the main song after "Merge into the main song" on a branch */
  private async pendingMerge() {
    let m: MergeRequest | null = null;
    try { m = JSON.parse(sessionStorage.getItem('bts-merge') || 'null'); sessionStorage.removeItem('bts-merge'); } catch { /* ignore */ }
    // only a merge asked for a moment ago, for this song
    if (!m || m.into !== this.songId || !(Date.now() - (m.at ?? 0) < 60_000)) return;
    let branch: SongSnap;
    try { branch = await loadSnapshot(m.from); } catch { toast("Couldn't load the branch. Nothing was changed."); return; }
    const req = m;
    if (req.mode === 'bars') {
      // the songs must still line up exactly as when the bars were picked; otherwise change nothing
      const plan = mergePlan(req.base, branch, this.store.snap());
      if (!plan.aligned) { toast('Bars were added or removed since you picked them, so nothing was merged. Open the branch and merge again.', 7000); return; }
    }
    const ok = await restoreWithBackup({
      snap: branch,
      backup: () => this.versions.save(`Before merging "${req.name}"`),
      restore: (b) => this.applyMerge(b, req),
      askRetry: () => confirmBox('Could not save a safety copy', 'The main song was not changed. Merging needs a safety copy of it first, and that could not be saved (check your connection).', 'Try again'),
    });
    if (!ok) return;
    toast(`Merged "${req.name}" into the main song. Ctrl+Z undoes it.`, 5000);
    if (await confirmBox('Merged. Tidy up the branch?', `Move the branch "${req.name}" to the Trash? You can restore it from there any time.`, 'Move to Trash')) {
      await fetch('/api/songs?id=' + req.from, { method: 'DELETE' }).catch(() => null);
    }
  }
  /** Take the picked bars (bar by bar, so comments keep their bars), or replace the song when asked to */
  private applyMerge(branch: SongSnap, req: MergeRequest) {
    const cur = this.store.snap();
    if (req.mode === 'replace') { this.store.replaceAll({ ...branch, title: cur.title }); return; }
    this.store.t(() => {
      for (const i of req.bars) {
        if (i < 0 || i >= cur.master.length) continue;
        const bm = branch.master[i];
        if (JSON.stringify(cur.master[i]) !== JSON.stringify(bm)) this.store.setMaster(i, { ...bm, ro: bm.ro ?? undefined, rc: bm.rc ?? undefined, alt: bm.alt ?? undefined, dbl: bm.dbl ?? undefined, tempo: bm.tempo ?? undefined, section: bm.section ?? undefined });
        cur.tracks.forEach((t, ti) => {
          const bt = branch.tracks.find((x) => x.id === t.id);
          if (bt && JSON.stringify(t.bars[i]) !== JSON.stringify(bt.bars[i])) this.store.setBar(ti, i, bt.bars[i]);
        });
      }
      if (req.tempo && branch.tempo !== cur.tempo) this.store.setMeta('tempo', branch.tempo);
      if (req.notes && branch.notes !== cur.notes) this.store.setMeta('notes', branch.notes);
      for (const id of req.tones) {
        const ti = cur.tracks.findIndex((t) => t.id === id);
        const bt = branch.tracks.find((t) => t.id === id);
        if (ti >= 0 && bt) this.store.setTrack(ti, 'tone', bt.tone);
      }
    });
  }

  // ======================= riff bank =======================
  private renderRiffs() {
    renderRiffBank(this.drawer, {
      drawerHead: (t) => this.drawerHead(t),
      track: () => { const t = this.tr(); return { kind: t.kind, tuning: t.tuning, name: t.name }; },
      cursorBar: () => this.cur.bar,
      place: (bars, masters, at, mode) => this.placeBars(bars, masters, at, mode),
    }, { onSaveHint: 'In Edit mode, select bars and open ⋮ → Save riff. Drag a riff onto the tab or use the buttons below.' });
  }
  private placeBars(bars: BeatData[][], masters: MasterBarData[], at: number, mode: 'insert' | 'over') {
    if (!this.editing) return toast('Turn on Edit to add bars.');
    if (this.preview) return toast('Previewing. Go back to the current song to add bars.');
    const s = this.store.snap();
    if (mode === 'insert') {
      const ms = bars.map((_, i) => masters[i] ?? masters[masters.length - 1] ?? { num: 4, den: 4 });
      this.store.insertBars(at, ms, s.tracks.map((_, ti) => (ti === this.track ? bars : undefined)));
      this.selectBars(at, at + bars.length - 1);
    } else {
      this.store.t(() => {
        const need = at + bars.length - this.store.snap().master.length;
        if (need > 0) { const m = s.master[s.master.length - 1]; this.store.insertBars(s.master.length, Array.from({ length: need }, () => ({ num: m.num, den: m.den }))); }
        bars.forEach((b, i) => {
          // the riff's bars keep their own time signature
          const m = masters[i], cur = this.store.snap().master[at + i];
          if (m && cur && (m.num !== cur.num || m.den !== cur.den)) this.store.setMaster(at + i, { num: m.num, den: m.den });
          this.store.setBar(this.track, at + i, b);
        });
      });
      this.selectBars(at, at + bars.length - 1);
    }
  }
  private saveRiff() {
    const r = this.selRange();
    const from = r ? r[0].bar : this.cur.bar, to = r ? r[1].bar : this.cur.bar;
    const s = this.store.snap();
    const tr = s.tracks[this.track];
    saveRiffDialog({
      bars: tr.bars.slice(from, to + 1).map((b) => clone(b)), masters: s.master.slice(from, to + 1), trackKind: tr.kind, tuning: tr.tuning,
      tempo: s.master[from]?.tempo ?? s.tempo,
      from: s.title, label: from === to ? `bar ${from + 1}` : `bars ${from + 1}–${to + 1}`,
    });
  }

  // ======================= comments, reactions and recent changes =======================
  openComments(barKey: string | null) {
    showBar(barKey);
    if (this.drawerTab !== 'comments' || this.drawer.classList.contains('hidden')) this.openDrawer('comments');
    else this.renderComments();
  }
  private talkDirty = false;
  private onTalkChange() {
    this.drawOverlay();
    this.updateCornerBadge();
    if (this.drawerTab !== 'comments' || this.drawer.classList.contains('hidden')) return;
    // don't redraw under someone typing a comment; catch up when they leave the box
    const a = document.activeElement as HTMLElement | null;
    if (a && this.drawer.contains(a) && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) {
      if (!this.talkDirty) { this.talkDirty = true; a.addEventListener('blur', () => { this.talkDirty = false; setTimeout(() => { if (this.drawerTab === 'comments') this.renderComments(); }, 150); }, { once: true }); }
      return;
    }
    this.renderComments();
  }
  private updateCornerBadge() {
    const n = this.talk.unread(this.songId);
    const b = this.root.querySelector('.corner-btn') as HTMLElement | null;
    if (!b) return;
    b.classList.toggle('has-news', n > 0);
    b.setAttribute('aria-label', n ? `More options, ${n} new comment${n > 1 ? 's' : ''}` : 'More options');
  }
  private sectionAt(i: number): string | undefined {
    const m = this.store.snap().master;
    for (let j = Math.min(i, m.length - 1); j >= 0; j--) if (m[j]?.section) return m[j].section;
    return undefined;
  }
  private barLabel(i: number) { const sec = this.sectionAt(i); return `Bar ${i + 1}${sec ? ` · ${sec}` : ''}`; }
  private renderComments() {
    renderTalk(this.drawer, {
      talk: this.talk, songId: this.songId,
      here: () => {
        const key = this.store.barKey(this.cur.bar);
        if (!key) return null;
        const anchor: Anchor = { bar: key, barNo: this.cur.bar, section: this.sectionAt(this.cur.bar) };
        const tr = this.tr();
        const note = this.noteAtCursor();
        const noteAnchor = note && tr ? { ...anchor, track: tr.id, beat: this.cur.beat, string: tr.kind === 'drums' ? undefined : this.cur.string } : undefined;
        return { anchor, label: this.barLabel(this.cur.bar).replace('Bar', 'bar'), noteAnchor, noteLabel: note && tr ? `${tr.name}, beat ${this.cur.beat + 1}${tr.kind === 'drums' ? '' : `, string ${this.cur.string}`}` : undefined };
      },
      jump: (i, a) => {
        if (a?.track) { const ti = this.store.snap().tracks.findIndex((t) => t.id === a.track); if (ti >= 0 && ti !== this.track) this.selectTrack(ti); }
        if (a?.string) this.cur.string = a.string;
        this.moveTo(i, a?.beat ?? 0);
      },
      barLabel: (i) => this.barLabel(i),
      trackName: (id) => this.store.snap().tracks.find((t) => t.id === id)?.name ?? 'a deleted track',
      drawerHead: (t) => this.drawerHead(t),
    });
    this.updateCornerBadge();
  }
  /** 💬 2 and reaction emoji at the top left of bars people talked about */
  private drawTalkMarkers() {
    const lookup = this.api.renderer.boundsLookup!;
    const keys = this.store.barKeys();
    const count = new Map<string, number>();
    for (const c of this.talk.all()) if (!c.parent && !c.resolved) count.set(c.anchor.bar, (count.get(c.anchor.bar) ?? 0) + 1);
    keys.forEach((k, bi) => {
      const n = count.get(k) ?? 0;
      const reacts = this.talk.reactionsFor('bar:' + k);
      if (!n && !reacts.size) return;
      const ab = this.atBeat(this.track, bi, 0);
      const bb = ab && lookup.findBeat(ab);
      if (!bb) return;
      const rb = bb.barBounds.realBounds;
      const em = [...reacts.entries()].map(([e, names]) => `${e}${names.length > 1 ? names.length : ''}`).join(' ');
      this.overlay.append(h('button', {
        class: 'bar-talk', style: { left: rb.x + 18 + 'px', top: this.tagTop(bb) + 'px' }, onmousedown: (e: Event) => e.stopPropagation(),
        title: `${n ? `${n} comment${n > 1 ? 's' : ''}` : ''}${n && reacts.size ? ' · ' : ''}${[...reacts.entries()].map(([e, names]) => `${e} ${names.join(', ')}`).join(' · ')}`,
        'aria-label': `Bar ${bi + 1}: ${n} comment${n === 1 ? '' : 's'}${reacts.size ? ', reactions ' + em : ''}. Open`,
        onclick: () => this.openComments(k),
      }, n ? `💬 ${n}` : '', n && em ? ' ' : '', em));
    });
  }
  /** Remember what each bar looked like, and log my own edits as "recent changes" for bandmates to react to */
  private talkPrev: { keys: string[]; bars: Map<string, string[]> } | null = null;
  private noteChanges(local: boolean) {
    const s = this.store.snap();
    const keys = this.store.barKeys();
    const bars = new Map(s.tracks.map((t) => [t.id, t.bars.map((b) => JSON.stringify(b))]));
    const prev = this.talkPrev;
    this.talkPrev = { keys, bars };
    if (!local || !prev || this.preview) return;
    if (keys.length !== prev.keys.length) {
      const added = keys.length > prev.keys.length;
      let at = 0;
      while (at < Math.min(keys.length, prev.keys.length) && keys[at] === prev.keys[at]) at++;
      const n = Math.abs(keys.length - prev.keys.length);
      const src = added ? keys : prev.keys;
      this.talk.record(added ? 'added' : 'removed', Array.from({ length: n }, (_, j) => ({ key: src[at + j] ?? src[at], no: at + j })));
      return;
    }
    for (const [id, now] of bars) {
      const before = prev.bars.get(id);
      if (!before || before.length !== now.length) continue;
      const changed: { key: string; no: number }[] = [];
      now.forEach((b, i) => { if (b !== before[i] && keys[i] === prev.keys[i]) changed.push({ key: keys[i], no: i }); });
      if (changed.length && changed.length <= 8) this.talk.record('edited', changed, id);
    }
  }

  // ======================= search index (song list search, #12) =======================
  private indexTimer = 0;
  private lastIndex = '';
  private scheduleIndex(ms = 15_000) {
    clearTimeout(this.indexTimer);
    this.indexTimer = window.setTimeout(() => this.sendIndex(), ms);
  }
  /** Section names, notes above bars and the song notes, so the song list can search inside songs */
  private sendIndex() {
    const s = this.store.snap();
    if (!s.tracks.length) return;
    const uniq = (a: (string | undefined)[]) => [...new Set(a.filter((x): x is string => !!x && !!x.trim()).map((x) => x.trim()))];
    const index = {
      sections: uniq(s.master.map((m) => m.section)).slice(0, 60),
      texts: uniq(s.tracks.flatMap((t) => t.bars.flatMap((b) => b.map((x) => x.txt)))).slice(0, 60),
      notes: (s.notes ?? '').slice(0, 400), bars: s.master.length, tempo: s.tempo,
    };
    const key = JSON.stringify(index);
    if (key === this.lastIndex) return;
    this.lastIndex = key;
    void fetch('/api/songs', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: this.songId, index }), keepalive: true }).catch(() => { this.lastIndex = ''; });
  }

  private buildUI(): HTMLElement {
    this.atEl = h('div', { class: 'at' });
    this.overlay = h('div', { class: 'overlay' });
    const wrap = h('div', { class: 'at-wrap' }, this.atEl, this.overlay);
    this.scoreArea = h('div', { class: 'score-area', tabindex: '-1' }, wrap, this.palette.el);
    wrap.addEventListener('mousedown', this.onScoreMouseDown);
    wrap.addEventListener('dblclick', this.onNoteMenu);
    wrap.addEventListener('contextmenu', this.onNoteMenu);
    // drag a riff from the riff bank onto the tab
    wrap.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('application/x-bts-riff')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; wrap.classList.add('drop-ok'); } });
    wrap.addEventListener('dragleave', () => wrap.classList.remove('drop-ok'));
    wrap.addEventListener('drop', (e) => {
      wrap.classList.remove('drop-ok');
      const id = e.dataTransfer?.getData('application/x-bts-riff');
      if (!id) return;
      e.preventDefault();
      const r = riffById(id);
      if (!r || this.preview) return;
      if (!this.editing) return toast('Turn on Edit to drop a riff.');
      const rect = this.atEl.getBoundingClientRect();
      const bar = this.barAt(e.clientX - rect.left, e.clientY - rect.top);
      const tr = this.tr();
      const bars = fitRiff(r, tr.kind, tr.tuning);
      if (typeof bars === 'string') { toast(bars); return; }
      const at = bar === null ? this.store.snap().master.length : bar + 1;
      this.placeBars(bars, r.masters.map((m) => ({ num: m.num, den: m.den })), at, 'insert');
      toast(`"${r.name}" dropped in after bar ${at}. Ctrl+Z undoes it.`);
    });
    this.statusEl = h('span', { class: 'status', role: 'status', 'aria-live': 'polite' });
    this.peersEl = h('div', { class: 'peers' });
    this.posEl = h('span', { class: 'pos' }, '0:00 / 0:00');
    this.titleInput = h('input', { class: 'title-input', value: this.songTitle, title: 'Rename song' });
    this.titleInput.addEventListener('change', async () => {
      const t = this.titleInput.value.trim() || 'Untitled';
      this.store.setMeta('title', t);
      await fetch('/api/songs', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: this.songId, title: t }) });
    });
    this.titleInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.titleInput.blur(); });

    this.playBtn = h('button', { class: 'play', title: 'Play (Space)', onclick: () => this.togglePlay() }, '▶');
    const stop = h('button', { title: 'Stop', 'aria-label': 'Stop', onclick: () => this.api?.stop() }, '■');
    const speedVal = h('span', { class: 'val' }, '100%');
    const speed = h('input', { type: 'range', min: '25', max: '150', step: '5', value: '100', title: 'Playback speed' });
    this.setSpeed = (v) => { this.speedNow = v; speed.value = String(v); speedVal.textContent = v + '%'; if (this.api) this.api.playbackSpeed = v / 100; };
    speed.addEventListener('input', () => this.setSpeed(+speed.value));
    const volumeValue = h('span', { class: 'val', 'aria-hidden': 'true' }, '100%');
    const volume = h('input', { type: 'range', min: '0', max: '100', value: '100', 'aria-label': 'Song volume', 'aria-valuetext': '100%' });
    volume.addEventListener('input', () => {
      const percent = `${volume.value}%`;
      volumeValue.textContent = percent;
      volume.setAttribute('aria-valuetext', percent);
      if (this.studio) this.studio.masterVolume = Number(volume.value) / 100;
      if (this.recording) this.recording.masterVolume = Number(volume.value) / 100;
    });
    const loop = h('button', { class: 'toggle loop-btn', title: 'Loop the song or selected bars and beats' }, '⟲ Loop');
    const file = h('input', { type: 'file', accept: 'audio/*' });
    this.changeMix = () => {
      if (!this.recording) { file.click(); return; }
      this.api.stop();
      this.recording.dispose();
      this.recording = undefined;
      if (this.studio?.output) this.studio.output.handler = this.studio;
    };
    file.onchange = () => {
      const source = file.files?.[0];
      if (!source) return;
      file.value = '';
      const audio = new Audio(URL.createObjectURL(source));
      audio.onerror = () => { URL.revokeObjectURL(audio.src); toast('Cannot play this file. Try WAV or MP3.'); };
      audio.onloadedmetadata = () => {
        const out = this.studio?.output;
        if (!out || this.destroyed || this.recording) { URL.revokeObjectURL(audio.src); return; }
        this.api.stop();
        this.recording = new Recording(audio, out, () => this.api.stop(), () => this.onInterrupted());
        out.handler = this.recording;
        this.recording.masterVolume = +volume.value / 100;
        this.recording.playbackRate = +speed.value / 100;
        toast('Playing ' + source.name + ' for this session. Choose Remove mix in the ⚙ menu to hear individual instruments and clicks.');
      };
    };
    this.soloCurrent = h('button', { class: 'toggle', title: 'Solo current track', onclick: () => {
      const mix = this.mixFor(this.tr().id);
      mix.solo = !mix.solo;
      this.applyMixer();
      this.renderSide();
    } }, 'Solo');
    this.setLoop = (on) => {
      this.loopOn = on;
      this.loopSection = null;
      loop.classList.toggle('on', on);
      this.applyLoop();
      if (!on && this.trainer) stopTrainer();
      this.renderStrip();
    };
    loop.addEventListener('click', () => this.setLoop(!this.loopOn));
    const sound = (label: string, title: string, get: () => boolean, set: (v: boolean) => void) => {
      const b = h('button', { class: 'toggle', title, 'aria-pressed': 'false' }, label);
      b.addEventListener('click', () => { if (!this.studio) return; set(!get()); b.classList.toggle('on', get()); b.setAttribute('aria-pressed', String(get())); });
      return b;
    };
    const metronome = sound('Metronome', 'Click on every beat', () => !!this.studio?.metronome, (v) => this.studio!.setMetronome(v));
    const countIn = sound('Count in', 'Count one bar before playing', () => !!this.studio?.countIn, (v) => { this.studio!.countIn = v; this.studio!.countInBeats = this.store.snap().master[0]?.num ?? 4; });
    const from = h('select', null, ...[50, 60, 70, 80, 90].map((v) => h('option', { value: String(v), selected: v === 70 }, v + '%')));
    const by = h('select', null, ...[5, 10].map((v) => h('option', { value: String(v) }, `+${v}%`)));
    const trainBtn = h('button', { class: 'toggle', 'aria-pressed': 'false' }, 'Speed trainer');
    const trainNote = h('p', { class: 'hint', 'aria-live': 'polite' });
    this.onTrainer = () => {
      const t = this.trainer;
      trainBtn.classList.toggle('on', !!t);
      trainBtn.setAttribute('aria-pressed', String(!!t));
      trainNote.textContent = !t ? 'Loops the selected bars and speeds up after every pass, up to 100%.' : this.speedNow >= 100 ? 'Full speed. Keep looping, or turn it off.' : `Pass ${t.pass} at ${this.speedNow}%, then ${nextSpeed(this.speedNow, t.step)}%.`;
    };
    const stopTrainer = () => { this.trainer = null; this.setSpeed(100); this.onTrainer(); };
    const startTrainer = () => {
      this.trainer = { step: +by.value, pass: 1 };
      this.setSpeed(+from.value);
      this.passes.reset();
      if (!this.loopOn) { if (!this.selRange()) toast('Looping the whole song. To train one part, select bars or hold a section name first.', 4500); this.setLoop(true); }
      this.onTrainer();
    };
    trainBtn.addEventListener('click', () => { if (this.trainer) stopTrainer(); else startTrainer(); });
    for (const s of [from, by]) s.addEventListener('change', () => { if (this.trainer) startTrainer(); });
    this.onTrainer();
    const trainer = h('div', { class: 'trainer' }, trainBtn, h('div', { class: 'trainer-row' }, h('label', null, 'Start at', from), h('label', null, 'Each pass', by)), trainNote);
    this.undoBtn = h('button', { class: 'undo-btn', title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', disabled: true, onclick: () => this.action('undo') }, '↶');
    this.redoBtn = h('button', { class: 'undo-btn', title: 'Redo (Ctrl+Shift+Z)', 'aria-label': 'Redo', disabled: true, onclick: () => this.action('redo') }, '↷');
    for (const ev of ['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const) this.store.undo.on(ev, this.updateUndo);
    window.addEventListener('resize', this.fitTitle);
    this.titleInput.addEventListener('input', this.fitTitle);
    const palBtn = h('button', { class: 'toggle edit-toggle', title: 'Edit mode. Use ⋮ on a bar or double-click or right-click a note for tools.', 'aria-pressed': 'false' }, '✎ Edit');
    palBtn.addEventListener('click', () => {
      this.editing = !this.editing;
      palBtn.classList.toggle('on', this.editing);
      palBtn.setAttribute('aria-pressed', String(this.editing));
      palBtn.textContent = this.editing ? '✓ Editing' : '✎ Edit';
      this.root.classList.toggle('editing', this.editing);
      this.root.classList.toggle('keypad-on', this.editing && !this.keypad.classList.contains('closed'));
      this.fretBuf = '';
      this.palette.hide();
      this.hideRepeatBtn();
      this.drawOverlay();
    });
    const zoom = this.zoomSelect(window.innerWidth < 640 ? 0.8 : 1.05);

    this.trackList = h('div', { class: 'tracks' });
    this.readerTracks = h('nav', { class: 'reader-tracks', 'aria-label': 'Score tracks', hidden: true });
    this.drawer = h('div', { class: 'drawer hidden' });

    // tone lives in each instrument's ⚙ settings; export, tempo and notes in the corner menu
    const tabs: [string, string][] = [['audio', 'Audio → tab'], ['keys', 'Shortcuts']];
    const tabBtns = h('div', { class: 'drawer-tabs' }, ...tabs.map(([id, label]) => h('button', { 'data-tab': id, onclick: () => this.openDrawer(id) }, label)));

    return h('div', { class: 'editor' },
      h('header', { class: 'top' },
        h('button', { class: 'ghost back-btn', onclick: () => this.onExit(), title: 'Back to songs' }, '←', h('span', { class: 'back-label' }, ' Songs')),
        this.titleInput,
        this.statusEl,
        h('div', { class: 'spacer' }),
        this.peersEl,
        tabBtns,
      ),
      this.readerTracks,
      h('div', { class: 'transport' },
        this.playBtn, stop, this.posEl, (this.busyEl = h('span', { class: 'busy' })),
        palBtn, this.undoBtn, this.redoBtn,
        h('div', { class: 'spacer' }),
        h('label', { class: 'zoom-label' }, 'Zoom ', zoom),
      ),
      h('div', { class: 'preview-banner' }),
      (this.strip = h('nav', { class: 'song-strip', 'aria-label': 'Instruments and sections', hidden: true }, (this.stripTracks = h('div', { class: 'strip-tracks' })), (this.stripSections = h('div', { class: 'strip-sections' })))),
      h('div', { class: 'main' },
        this.scoreArea,
        this.drawer,
        buildDock({
          mixer: h('aside', { class: 'side' }, h('label', { class: 'song-volume' }, 'Volume', volume, volumeValue), this.trackList),
          speed: h('label', { class: 'speed' }, 'Speed', speed, speedVal),
          controls: [loop, this.soloCurrent, metronome, countIn, this.buildCornerMenu()],
          extra: trainer,
        }),
      ),
      (this.keypad = this.buildKeypad()),
    );
  }

  private zoomSelect(now: number) {
    const el = h('select', { title: 'Zoom', 'aria-label': 'Zoom' }, ...[0.8, 0.9, 1.05, 1.2, 1.4].map((z) => h('option', { value: String(z), selected: Math.abs(z - now) < 0.01 }, Math.round(z * 100) + '%')));
    el.addEventListener('change', () => {
      (this.api.settings.display as any).scale = +el.value; this.api.updateSettings(); this.api.render();
      this.root.querySelectorAll<HTMLSelectElement>('select[title=Zoom]').forEach((x) => { x.value = el.value; });
    });
    return el;
  }

  // ======================= corner menu (bottom right) =======================
  private cornerPanel: HTMLDivElement | null = null;
  private buildCornerMenu(): HTMLElement {
    const btn = h('button', { class: 'corner-btn', title: 'Sound, export and song options', 'aria-label': 'Song settings' }, '⚙');
    const wrap = h('div', { class: 'corner-menu' }, btn);
    const close = () => { this.cornerPanel?.remove(); this.cornerPanel = null; btn.classList.remove('on'); document.removeEventListener('pointerdown', outside, true); };
    const outside = (e: Event) => { if (this.cornerPanel && !wrap.contains(e.target as Node)) close(); };
    btn.addEventListener('click', () => {
      if (this.cornerPanel) { close(); return; }
      const st = this.studio;
      const sw = (label: string, hint: string, on: boolean, set: (v: boolean) => void) => {
        const b = h('button', { class: 'corner-item switch' + (on ? ' on' : ''), title: hint }, h('span', null, label), h('span', { class: 'sw' }));
        b.addEventListener('click', () => { const v = !b.classList.contains('on'); b.classList.toggle('on', v); set(v); });
        return b;
      };
      const item = (label: string, onClick: () => void, hint = '') => h('button', { class: 'corner-item', title: hint, onclick: () => { close(); onClick(); } }, label);
      const tracks = this.store.snap().tracks;
      const phone = window.matchMedia('(max-width: 640px)').matches;
      const p = h('div', { class: 'corner-panel' },
        h('div', { class: 'corner-group' }, phone ? 'Sound and view' : 'Sound'),
        sw('High-quality sound', 'Renders at 48 kHz and records distorted guitars as four takes, like a studio mix. Takes longer to prepare and uses more processing.', !!st?.hq, (v) => this.setHq(v)),
        ...(phone ? [h('label', { class: 'corner-zoom' }, 'Zoom', this.zoomSelect((this.api?.settings.display as any)?.scale ?? 0.8)), sw('Fret keypad', 'Number keys at the bottom of the screen', !this.keypad.classList.contains('closed'), (v) => this.setKeypad(v))] : []),
        h('div', { class: 'corner-group' }, 'Instruments'),
        ...tracks.map((t, i) => item(`⚙ ${t.name}`, () => this.trackSettings(i), 'Tone, tuning and name')),
        h('div', { class: 'corner-group' }, 'Song'),
        item('🕘 Versions', () => this.openDrawer('versions'), 'Earlier saved versions of this song'),
        ...(phone ? [item('🎙 Audio → tab', () => this.openDrawer('audio'), 'Turn a recording into tab')] : []),
        item('🎸 Riff bank', () => this.openDrawer('riffs'), 'Riffs, grooves and progressions the band saved'),
        item(this.meta.branchOf ? `🌿 Branches (on "${this.meta.branchName}")` : '🌿 Branches', () => this.openDrawer('branches'), 'Try ideas side by side, compare and merge'),
        item('📣 Tell the band what I did…', () => void this.postToChat()),
        item(`💬 Comments & changes${this.talk.unread(this.songId) ? ` (${this.talk.unread(this.songId)} new)` : ''}`, () => this.openComments(null)),
        item('⇩ Export…', () => this.exportDialog()),
        item('🎧 HQ render…', () => void this.openHqRender(false), 'Render the song in studio quality, shared with the whole band'),
        item(this.recording ? 'Remove mix' : '⇪ Upload mix…', () => this.changeMix(), 'Play a finished mix, starting at bar one, for this session'),
        item('✎ Tempo and notes…', () => this.songDialog()),
      );
      this.cornerPanel = p;
      wrap.append(p);
      btn.classList.add('on');
      document.addEventListener('pointerdown', outside, true);
    });
    return wrap;
  }

  /** Post a note to the band chat with a link to this song */
  private async postToChat() {
    const t = await promptText('Tell the band (posts in Band chat with a link to this song)', '', 'e.g. "Re-did the bridge, check bar 40"');
    if (!t || !t.trim()) return;
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: t.trim(), song: this.songId, songTitle: this.store.snap().title }) });
      if (!r.ok) throw new Error();
      toast('Posted to Band chat');
    } catch { toast("Couldn't post. Try again."); }
  }

  private setHq(on: boolean) {
    if (!this.studio) return;
    try { localStorage.setItem('bts-hq', on ? 'on' : 'off'); } catch { /* ignore */ }
    this.studio.hq = on;
    this.studioDirty = true;
    this.scheduleStudio(50);
    toast(on ? 'High-quality sound on. Preparing the audio…' : 'High-quality sound off');
  }

  /** The HQ render dialog (☰ menu, or the main menu's "Render HQ audio…" with auto = true, which starts rendering at once) */
  async openHqRender(auto: boolean) {
    const { openHqPanel } = await import('./hq/panel');
    // let a pending redraw of the tab finish, so the score the renderer reads is the song as it is now
    this.scheduleRender(0);
    // wait (up to 10 s) for the tab to be drawn: the score the renderer reads is then the song as it is now
    for (let i = 0; i < 100 && (this.rendering || !this.api?.score || !this.playerReady); i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 120));
    await openHqPanel({
      songId: this.songId,
      title: this.store.snap().title,
      snap: () => this.store.snap(),
      api: () => this.api,
      blocked: () => (this.preview ? 'Previewing a version. Restore it or go back to the song before rendering.' : !this.api?.score ? 'The tab is still loading. Try again in a moment.' : null),
      updatedAt: () => Date.now(),
    }, auto);
  }

  private exportDialog() {
    let pick = 'wav';
    const opts: [string, string, string][] = [
      ['wav', 'Audio (.wav)', 'The full mix as it sounds here, with tones and effects'],
      ['gp', 'Guitar Pro (.gp)', 'Opens in Guitar Pro, Songsterr and most tab apps'],
      ['midi', 'MIDI (.mid)', 'Notes only, for a DAW'],
      ['pdf', 'PDF / print', 'The tab on paper'],
    ];
    const list = h('div', { class: 'export-list' }, ...opts.map(([id, label, note]) => {
      const b = h('button', { class: 'export-opt' + (id === pick ? ' on' : ''), onclick: () => { pick = id; list.querySelectorAll('.export-opt').forEach((x) => x.classList.toggle('on', x === b)); } }, h('b', null, label), h('small', null, note));
      return b;
    }));
    modal('Export as', list, [
      { label: 'Cancel', onClick: () => {} },
      { label: 'Export', primary: true, onClick: () => {
        if (pick === 'wav') void this.exportWavToast();
        else if (pick === 'gp') this.exportGp();
        else if (pick === 'midi') this.api.downloadMidi();
        else this.api.print();
      } },
    ]);
  }

  private async exportWavToast() {
    const b = h('button', { class: 'export-progress', disabled: false }, 'Getting the audio ready…');
    const bar = h('div', { class: 'export-bar' }, b);
    document.body.append(bar);
    try { await this.exportWav(b); } finally { bar.remove(); }
  }

  private songDialog() {
    const s = this.store.snap();
    const tempo = h('input', { type: 'number', min: '20', max: '400', value: String(s.tempo) });
    const notes = h('textarea', { rows: '6', placeholder: 'Lyrics, key, ideas, who plays what…' }, s.notes);
    modal('Song', h('div', { class: 'form' }, h('label', null, 'Tempo (BPM)', tempo), h('label', null, 'Notes', notes),
      h('p', { class: 'hint' }, `${s.master.length} bars · ${s.tracks.length} track${s.tracks.length > 1 ? 's' : ''}`)), [
      { label: 'Cancel', onClick: () => {} },
      { label: 'Save', primary: true, onClick: () => {
        this.store.t(() => {
          this.store.setMeta('tempo', Math.max(20, Math.min(400, parseInt(tempo.value, 10) || 120)));
          this.store.setMeta('notes', notes.value);
        });
      } },
    ]);
  }

  private trackControlsKey = '';

  private renderSide() {
    if (!this.trackList) return;
    const s = this.store.snap();
    if (document.activeElement !== this.titleInput && s.title && this.titleInput.value !== s.title) this.titleInput.value = s.title;
    const solo = !!s.tracks[this.track] && this.mixFor(s.tracks[this.track].id).solo;
    this.soloCurrent.classList.toggle('on', solo);
    this.soloCurrent.setAttribute('aria-pressed', String(solo));
    const controlsKey = JSON.stringify([this.track, this.showAll, s.tracks.map((t) => {
      const { mute, solo } = this.mixFor(t.id);
      return [t.id, t.name, t.kind, t.tuning, t.tone.amp, mute, solo];
    })]);
    if (controlsKey !== this.trackControlsKey) {
      this.renderTrackControls(s.tracks);
      this.trackControlsKey = controlsKey;
    }
    if (this.drawerTab === 'tone') this.renderToneTab();
    if (this.drawerTab === 'song') this.renderSongTab();
    this.renderKeypad();
    this.renderStrip();
    this.fitTitle();
  }

  private renderTrackControls(tracks: SongSnap['tracks']) {
    renderReaderTracks(this.readerTracks, tracks, this.track, (i) => this.selectTrack(i));
    this.trackList.innerHTML = '';
    this.trackList.append(h('div', { class: 'side-title' }, 'Tracks'));
    tracks.forEach((t, i) => {
      const m = this.mixFor(t.id);
      const vol = h('input', { type: 'range', min: '0', max: '1.5', step: '0.05', value: String(m.vol), title: 'Volume', 'aria-label': `${t.name} volume` });
      vol.addEventListener('input', () => { m.vol = +vol.value; this.applyMixer(); });
      const mute = h('button', { class: 'mini' + (m.mute ? ' on' : ''), title: 'Mute', 'aria-label': `Mute ${t.name}`, 'aria-pressed': String(m.mute) }, 'M');
      mute.addEventListener('click', (e) => { e.stopPropagation(); m.mute = !m.mute; this.applyMixer(); this.renderSide(); });
      const solo = h('button', { class: 'mini' + (m.solo ? ' on solo' : ''), title: 'Solo', 'aria-label': `Solo ${t.name}`, 'aria-pressed': String(m.solo) }, 'S');
      solo.addEventListener('click', (e) => { e.stopPropagation(); m.solo = !m.solo; this.applyMixer(); this.renderSide(); });
      const icon = t.kind === 'drums' ? '🥁' : t.kind === 'bass' ? '🎸' : '🎸';
      const sub = t.kind === 'drums' ? 'Drums' : `${tuningName(t.kind, t.tuning)} · ${AMP_PRESETS[t.tone.amp]?.label ?? ''}`;
      const row = h('div', { class: 'track' + (i === this.track ? ' active' : ''), onclick: () => this.selectTrack(i) },
        h('div', { class: 'track-head' }, h('span', { class: 'ticon' }, icon),
          // a button, so the track can be picked with Tab and Enter too
          h('button', { class: 'tname', 'aria-pressed': String(i === this.track), 'aria-label': `${t.name} (${sub})${i === this.track ? ', selected' : ''}`, onclick: (e: Event) => { e.stopPropagation(); this.selectTrack(i); } }, h('b', null, t.name), h('small', null, sub)),
          h('button', { class: 'mini', title: 'Track settings', 'aria-label': `${t.name} settings`, onclick: (e: Event) => { e.stopPropagation(); this.trackSettings(i); } }, '⚙')),
        h('div', { class: 'track-mix' }, mute, solo, vol),
      );
      this.trackList.append(row);
    });
    const add = h('select', { class: 'add-track' },
      h('option', { value: '' }, '+ Add track…'),
      h('option', { value: 'guitar' }, 'Guitar (6 string)'), h('option', { value: 'guitar7' }, 'Guitar (7 string)'), h('option', { value: 'guitar8' }, 'Guitar (8 string)'),
      h('option', { value: 'bass' }, 'Bass (4 string)'), h('option', { value: 'bass5' }, 'Bass (5 string)'), h('option', { value: 'drums' }, 'Drums'));
    add.addEventListener('change', () => {
      const v = add.value; add.value = '';
      if (!v) return;
      if (v === 'guitar7') this.store.addTrack('guitar', 'Guitar 7', TUNINGS.guitar7[0].strings);
      else if (v === 'guitar8') this.store.addTrack('guitar', 'Guitar 8', TUNINGS.guitar8[0].strings);
      else if (v === 'bass5') this.store.addTrack('bass', 'Bass 5', TUNINGS.bass5[0].strings);
      else this.store.addTrack(v as TrackKind);
      this.selectTrack(this.store.snap().tracks.length - 1);
    });
    const all = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: this.showAll, onchange: (e: Event) => { this.showAll = (e.target as HTMLInputElement).checked; this.scheduleRender(0); } }), ' Show all tracks');
    this.trackList.append(add, all);
  }

  /** Open an instrument's settings (name, tuning, tone) in the side drawer */
  private trackSettings(i: number) {
    if (i !== this.track) this.selectTrack(i);
    this.drawerTab = 'tone';
    this.drawer.classList.remove('hidden');
    this.renderToneTab();
    this.root.querySelectorAll('.drawer-tabs button').forEach((b) => b.classList.remove('on'));
  }

  /** Name, tuning, capo, move and delete: the top of an instrument's settings */
  private trackSection(i: number) {
    const t = this.store.snap().tracks[i];
    const name = h('input', { value: t.name });
    name.addEventListener('change', () => { const v = name.value.trim(); if (v && v !== t.name) this.store.setTrack(i, 'name', v); });
    const fields: HTMLElement[] = [];
    if (t.kind !== 'drums') {
      const group = TUNINGS[tuningGroup(t.kind, t.tuning.length)] ?? [];
      const tuneSel = h('select', null, ...group.map((g) => h('option', { value: g.strings.join(','), selected: g.strings.join() === t.tuning.join() }, g.name)),
        h('option', { value: 'custom', selected: !group.some((g) => g.strings.join() === t.tuning.join()) }, 'Custom…'));
      const custom = h('input', { value: t.tuning.slice().reverse().map(midiToName).join(' '), placeholder: 'Low to high, like D2 A2 D3 G3 B3 E4' });
      const capo = h('input', { type: 'number', min: '0', max: '12', value: String(t.capo || 0) });
      const apply = () => {
        const notes = custom.value.trim().split(/[\s,]+/).map(nameToMidi);
        if (notes.some((n) => n === null) || notes.length !== t.tuning.length) { toast(`Enter ${t.tuning.length} notes like D2 A2 D3 G3 B3 E4`); return; }
        this.store.t(() => {
          this.store.setTrack(i, 'tuning', (notes as number[]).reverse());
          this.store.setTrack(i, 'capo', Math.max(0, Math.min(12, parseInt(capo.value, 10) || 0)));
        });
      };
      const strings = h('label', { class: 'tone-strings', hidden: tuneSel.value !== 'custom' }, 'Strings (low to high)', custom);
      tuneSel.addEventListener('change', () => {
        strings.hidden = tuneSel.value !== 'custom';
        if (!strings.hidden) { custom.focus(); custom.select(); return; }
        custom.value = tuneSel.value.split(',').map(Number).reverse().map(midiToName).join(' ');
        apply();
      });
      custom.addEventListener('change', apply);
      capo.addEventListener('change', apply);
      fields.push(h('label', null, 'Tuning', tuneSel), h('label', null, 'Capo', capo), strings);
    }
    const actions = h('div', { class: 'row track-actions' },
      h('button', { onclick: () => { this.store.moveTrack(i, -1); this.trackSettings(Math.max(0, i - 1)); } }, '↑ Move up'),
      h('button', { class: 'danger', onclick: async () => {
        if (this.store.snap().tracks.length <= 1) { toast('A song needs at least one track'); return; }
        if (!(await confirmBox('Delete this track?', `"${t.name}" and everything in it will be removed for everyone. You can undo.`))) return;
        this.store.removeTrack(i); this.selectTrack(Math.max(0, i - 1)); this.openDrawer('tone');
      } }, 'Delete track'));
    return { fields, name: h('label', null, 'Name', name), actions };
  }

  openDrawer(tab: string) {
    if (this.drawerTab === tab && !this.drawer.classList.contains('hidden')) {
      this.drawer.classList.add('hidden'); this.drawerTab = '';
    } else {
      this.drawerTab = tab;
      this.drawer.classList.remove('hidden');
      if (tab === 'tone') this.renderToneTab();
      if (tab === 'audio') void this.renderAudioTab();
      if (tab === 'song') this.renderSongTab();
      if (tab === 'versions') void this.versions.renderPanel(this.drawer);
      if (tab === 'keys') this.renderKeysTab();
      if (tab === 'comments') this.renderComments();
      if (tab === 'riffs') this.renderRiffs();
      if (tab === 'branches') void this.renderBranchesTab();
    }
    this.root.querySelectorAll('.drawer-tabs button').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.tab === this.drawerTab));
  }

  private drawerHead(title: string) {
    return h('div', { class: 'drawer-head' }, h('h3', null, title), h('button', { class: 'mini', onclick: () => this.openDrawer(this.drawerTab) }, '✕'));
  }

  private renderToneTab() {
    const song = this.store.snap();
    const t = song.tracks[this.track];
    const previous = this.drawer.querySelector<HTMLElement>('.tone-panel');
    const sameTrack = previous?.dataset.track === t?.id;
    const scroll = sameTrack ? this.drawer.scrollTop : 0;
    const section = (key: string, title: string) => h('details', {
      class: key, open: sameTrack && !!previous?.querySelector(`.${key}[open]`),
    }, h('summary', null, title));
    const advanced = section('tone-advanced', t?.kind === 'drums' ? 'Advanced drum settings' : 'Advanced tone, pedals & EQ');
    const mix = section('tone-mix', 'Band presets & master mix');
    this.drawer.innerHTML = '';
    if (!t) { this.drawer.append(this.drawerHead('Instrument settings')); return; }
    const panel = h('div', { class: 'tone-panel', 'data-track': t.id, role: 'dialog', 'aria-label': 'Instrument settings' });
    const instrument = h('select', { onchange: (e: Event) => this.trackSettings(+(e.target as HTMLSelectElement).value) },
      ...song.tracks.map((track, i) => h('option', { value: String(i), selected: i === this.track }, track.name)));
    const { fields, name, actions } = this.trackSection(this.track);
    const setup = section('tone-setup', 'Track name & order');
    setup.append(name, actions);
    const basics = h('div', { class: 'tone-fields' }, h('label', null, 'Instrument', instrument));
    const close = () => {
      this.openDrawer('tone');
      panel.remove();
    };
    panel.append(h('div', { class: 'drawer-head' }, h('h3', null, 'Instrument settings'),
      h('button', { class: 'mini', 'aria-label': 'Close instrument settings', onclick: close }, '×')),
      basics, setup, advanced, mix,
      h('div', { class: 'tone-footer' }, h('span', null, 'Changes save automatically'), h('button', { class: 'primary', onclick: close }, 'Done')));
    this.drawer.append(panel);
    mix.append(h('div', { class: 'section-label' }, 'Genre presets (whole band)'),
      h('div', { class: 'genre-row' }, ...GENRES.map((g) => h('button', { class: 'genre', title: g.note, onclick: () => this.applyGenre(g.id) }, g.label))));

    const setTone = (patch: Partial<ToneData>, live = true) => {
      const cur = this.store.snap().tracks[this.track].tone;
      const next = { ...cur, ...patch, fx: { ...(cur.fx ?? {}), ...(patch.fx ?? {}) } } as ToneData;
      if (live) this.studio?.setTrackTone(t.id, next);
      return next;
    };
    const save = (patch: Partial<ToneData>) => this.store.setTrack(this.track, 'tone', setTone(patch));
    const knob = (label: string, value: number, min: number, max: number, step: number, fmt: (v: number) => string, onLive: (v: number) => Partial<ToneData>) => {
      const val = h('span', { class: 'val' }, fmt(value));
      const inp = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value) });
      inp.addEventListener('input', () => { val.textContent = fmt(+inp.value); setTone(onLive(+inp.value)); });
      inp.addEventListener('change', () => save(onLive(+inp.value)));
      return h('label', { class: 'knob' }, h('span', null, label), inp, val);
    };
    const db = (v: number) => `${v > 0 ? '+' : ''}${v} dB`;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`);
    const fx = t.tone.fx ?? {};

    if (t.kind === 'drums') {
      const kit = t.tone.kit ?? 'punchy';
      const kits = h('select', null, ...Object.entries(KITS).map(([id, k]) =>
        h('option', { value: id, selected: id === kit, title: k.note }, k.label)));
      kits.onchange = () => save({ kit: kits.value });
      basics.append(h('label', null, 'Drum kit', kits));
      advanced.append(
        knob('Humanize', t.tone.human ?? 0.5, 0, 1, 0.05, pct, (v) => ({ human: v })),
        knob('Level', t.tone.level ?? 0, -12, 6, 1, db, (v) => ({ level: v })),
        h('p', { class: 'hint' }, 'Each kit is mixed like a record: separate kick, snare, toms and cymbals, plus room mics. Humanize adds small timing and velocity changes and a natural hi-hat feel. Kit and humanize changes re-record the drums.'));
    } else {
      const ids = (Object.keys(AMPS) as ToneData['amp'][]).filter((a) => AMPS[a].kinds.includes(t.kind));
      const tones = h('select', null, ...ids.map((a) =>
        h('option', { value: a, selected: t.tone.amp === a, title: AMPS[a].note }, AMPS[a].label)));
      tones.onchange = () => save({ amp: tones.value as ToneData['amp'] });
      basics.append(h('label', null, 'Tone', tones), ...fields);
      if (t.kind === 'guitar') {
        const dbl = h('input', { type: 'checkbox', checked: this.studio?.isDouble(t) ?? false });
        dbl.addEventListener('change', () => save({ double: dbl.checked }));
        advanced.append(h('label', { class: 'check' }, dbl, ' Double-track (two takes, left and right)'));

      }
      advanced.append(
        knob('Amp gain', t.tone.gain ?? 0, -12, 12, 1, db, (v) => ({ gain: v })),
        knob('Humanize', t.tone.human ?? 0.5, 0, 1, 0.05, pct, (v) => ({ human: v })),
        knob('Level', t.tone.level ?? 0, -12, 6, 1, db, (v) => ({ level: v })),
        h('div', { class: 'section-label' }, 'Pedals'),
        knob('Compressor', fx.comp ?? 0, 0, 1, 0.05, (v) => (v ? pct(v) : 'off'), (v) => ({ fx: { comp: v } })),
        knob('Boost', fx.boost ?? 0, 0, 12, 1, (v) => (v ? db(v) : 'off'), (v) => ({ fx: { boost: v } })),
        knob('Chorus', fx.chorus ?? 0, 0, 0.8, 0.05, (v) => (v ? pct(v) : 'off'), (v) => ({ fx: { chorus: v } })),
        knob('Delay', fx.delay ?? 0, 0, 0.8, 0.05, (v) => (v ? pct(v) : 'off'), (v) => ({ fx: { delay: v } })),
        knob('Repeats', fx.delayFb ?? 0.35, 0, 0.85, 0.05, pct, (v) => ({ fx: { delayFb: v } })),
      );
      const div = h('select', null, ...[['16', '1/16'], ['8', '1/8'], ['8d', 'Dotted 1/8'], ['4', '1/4'], ['4d', 'Dotted 1/4']].map(([v, l]) => h('option', { value: v, selected: (fx.delayDiv ?? '8d') === v }, l)));
      div.addEventListener('change', () => save({ fx: { delayDiv: div.value as any } }));
      advanced.append(h('label', { class: 'knob' }, h('span', null, 'Delay time'), div, h('span')),
        knob('Reverb', fx.reverb ?? AMPS[t.tone.amp]?.reverb ?? 0.1, 0, 1, 0.05, pct, (v) => ({ fx: { reverb: v } })),
        h('div', { class: 'section-label' }, 'EQ'),
        knob('Low cut', fx.lowCut ?? (t.kind === 'bass' ? 30 : 70), 20, 200, 5, hz, (v) => ({ fx: { lowCut: v } })),
        knob('Mids', fx.mid ?? 0, -9, 9, 1, db, (v) => ({ fx: { mid: v } })),
        knob('High cut', fx.highCut ?? (t.kind === 'bass' ? 6000 : 10000), 3000, 16000, 250, hz, (v) => ({ fx: { highCut: v } })),
        h('p', { class: 'hint' }, 'Real amp captures (Neural Amp Modeler) and speaker cabinet recordings, built into the app so the whole band hears the same tone. Saved with the song.'));
    }
    const m = this.studio?.getMaster();
    if (!m) { this.drawer.scrollTop = scroll; return; }
    const mk = (key: keyof MasterSettings, label: string, min: number, max: number, step: number) => {
      const val = h('span', { class: 'val' }, String(m[key]));
      const inp = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(m[key]) });
      inp.addEventListener('input', () => { val.textContent = inp.value; this.studio?.setMaster({ [key]: +inp.value } as any); });
      inp.addEventListener('change', () => this.store.setMeta('mix', this.studio?.getMaster()));
      return h('label', { class: 'knob' }, h('span', null, label), inp, val);
    };
    const out = h('pre', { class: 'tab-preview hidden' });
    mix.append(h('div', { class: 'section-label' }, 'Troubleshooting'),
      h('button', { onclick: () => {
        out.classList.remove('hidden');
        let c: ReturnType<StudioEngine['check']> | undefined;
        try { c = this.studio?.check(); } catch (e) { out.textContent = 'Sound check failed: ' + ((e as Error)?.message || e); out.scrollIntoView({ block: 'nearest' }); return; }
        out.scrollIntoView({ block: 'nearest' });
        out.textContent = c ? [`Audio: ${c.ctx} @ ${c.rate} Hz · output level ${c.master}`, ...c.tracks.map((t) => `${t.id} (${t.kind}, ${t.amp}): ${t.playing ? 'playing' : 'paused'} at ${t.t}s · in ${t.dry} → amp ${t.wet}${t.bypassed ? ' (amp bypassed)' : ''}`), ...(c.errors.length ? ['Errors:', ...c.errors] : ['No errors'])].join('\n') : 'Not started yet. Press Play first.';
      } }, '🔊 Sound check (press while playing)'), out);
    mix.append(
      h('div', { class: 'section-label' }, 'Band mix (whole song)'),
      mk('bass', 'Bass', -12, 12, 1), mk('mid', 'Mid', -12, 12, 1), mk('treble', 'Treble', -12, 12, 1),
      mk('reverb', 'Room', 0, 1.5, 0.05), mk('volume', 'Master', 0, 1.5, 0.05),
      h('p', { class: 'hint' }, 'A limiter on the output keeps the mix from clipping.'),
    );
    this.drawer.scrollTop = scroll;
  }

  private applyGenre(id: string) {
    const g = GENRES.find((x) => x.id === id);
    if (!g) return;
    this.store.t(() => {
      this.store.snap().tracks.forEach((t, i) => {
        const base = t.kind === 'drums' ? g.drums : t.kind === 'bass' ? g.bass : g.guitar;
        this.store.setTrack(i, 'tone', { ...base, fx: { ...(base.fx ?? {}) } });
      });
    });
    this.studio?.setMaster(g.master);
    this.store.setMeta('mix', this.studio?.getMaster());
    toast(`${g.label} tone set for the whole band`);
    this.renderToneTab();
  }

  private renderSongTab() {
    const s = this.store.snap();
    this.drawer.innerHTML = '';
    const tempo = h('input', { type: 'number', min: '20', max: '400', value: String(s.tempo) });
    tempo.addEventListener('change', () => this.store.setMeta('tempo', Math.max(20, Math.min(400, parseInt(tempo.value, 10) || 120))));
    const notes = h('textarea', { rows: '6', placeholder: 'Lyrics, key, ideas, who plays what…' }, s.notes);
    notes.addEventListener('change', () => this.store.setMeta('notes', notes.value));
    this.drawer.append(this.drawerHead('Song'),
      h('label', null, 'Tempo (BPM)', tempo),
      h('label', null, 'Notes', notes),
      h('div', { class: 'section-label' }, 'Export'),
      h('div', { class: 'btn-col' },
        h('button', { onclick: (e: Event) => this.exportWav(e.currentTarget as HTMLButtonElement) }, 'Download audio (.wav)'),
        h('button', { onclick: () => this.exportGp() }, 'Download Guitar Pro file (.gp)'),
        h('button', { onclick: () => this.api.downloadMidi() }, 'Download MIDI'),
        h('button', { onclick: () => this.api.print() }, 'Print / save as PDF'),
      ),
      h('p', { class: 'hint' }, `${s.master.length} bars · ${s.tracks.length} track${s.tracks.length > 1 ? 's' : ''}`),
    );
  }

  /** Record the full mix as it sounds in the app (tones, effects, mixer) and download it as a WAV */
  private async exportWav(btn: HTMLButtonElement) {
    if (!this.studio || btn.disabled) return;
    const label = btn.textContent;
    btn.disabled = true;
    try {
      if (this.api.playerState === alphaTab.synth.PlayerState.Playing) this.api.pause();
      btn.textContent = 'Getting the audio ready…';
      if (this.studioDirty) { clearTimeout(this.studioTimer); this.studioReady = this.studioReady.then(() => this.syncStudio()); }
      await this.studioReady;
      await this.studio.waitSettled(); // the recording plays the whole song once, so all of it must be rendered
      const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
      const blob = await this.studio.recordMix((sec, total) => { btn.textContent = `Recording the mix… ${fmt(sec)} / ${fmt(total)} (plays silently once)`; });
      const a = h('a', { href: URL.createObjectURL(blob), download: (this.store.snap().title || 'song').replace(/[^\w\- ]+/g, '') + '.wav' });
      document.body.append(a); a.click(); a.remove();
      toast('Audio downloaded');
    } catch (e) {
      console.error(e);
      toast("Couldn't record the audio. Try again.");
    } finally {
      btn.disabled = false;
      btn.textContent = label ?? '';
    }
  }

  private exportGp() {
    const score = this.api.score;
    if (!score) return;
    const data = new alphaTab.exporter.Gp7Exporter().export(score, this.api.settings);
    const blob = new Blob([data as any], { type: 'application/octet-stream' });
    const a = h('a', { href: URL.createObjectURL(blob), download: (this.store.snap().title || 'song').replace(/[^\w\- ]+/g, '') + '.gp' });
    document.body.append(a); a.click(); a.remove();
  }

  private renderKeysTab() {
    const rows: [string, string][] = [
      ['0–9', 'Type a fret on the selected string (two digits for 10+)'],
      ['← → / ↑ ↓', 'Move between beats / strings'],
      ['Edit mode', 'Turn on Edit, then click ⋮ on the active bar or double-click or right-click a note for tools.'],
      ['Shift + ← → or drag', 'Select beats (select whole bars to copy bars)'],
      ['Ctrl + ← →', 'Jump to next / previous bar'],
      ['Ctrl + A', 'Select everything in this track'],
      ['Ctrl + C / X / V', 'Copy / cut / paste (works across tracks and songs)'],
      ['Ctrl + Shift + V', 'Paste as new bars'],
      ['Ctrl + D', 'Duplicate selection (bars are duplicated on all tracks)'],
      ['Ctrl + Z / Ctrl + Shift + Z', 'Undo / redo your own edits'],
      ['Enter or Insert', 'Insert a beat after the cursor'],
      ['Ctrl + Enter', 'Insert a bar after this one'],
      ['Del / Shift + Del / Ctrl + Del', 'Delete note / beat / bar'],
      ['+ / −', 'Shorter / longer note value'],
      ['Alt + 1 2 4 8 6 3 5', 'Whole, half, quarter, 8th, 16th, 32nd, 64th'],
      ['.  T  R  L', 'Dotted, triplet, rest, tie'],
      ['H  S  B  V', 'Hammer-on/pull-off, slide, bend, vibrato'],
      ['P  I  X  G', 'Palm mute, let ring, dead note, ghost note'],
      ['A  K  N  Q  Y', 'Accent, staccato, natural harmonic, pinch harmonic, tap'],
      ['Drums: K S H O C R P 1 2 3', 'Kick, snare, hi-hat closed/open, crash, ride, pedal hat, toms'],
      ['Space', 'Play / pause'],
      ['Esc', 'Clear selection, close tools'],
      ['?', 'This list'],
    ];
    this.drawer.innerHTML = '';
    this.drawer.append(this.drawerHead('Keyboard shortcuts'), h('table', { class: 'keys' }, ...rows.map(([a, b]) => h('tr', null, h('td', null, h('kbd', null, a)), h('td', null, b)))));
  }

  private async renderAudioTab() {
    this.drawer.innerHTML = '';
    this.drawer.append(this.drawerHead('Audio → tab'));
    const { buildAudioPanel } = await import('./audio2tab');
    this.drawer.append(buildAudioPanel({
      tempo: () => this.master()?.tempo ?? this.store.snap().tempo,
      track: () => this.tr(),
      insert: (bars, asNew) => this.insertTranscribed(bars, asNew),
      playPreview: () => {},
      setTuning: (strings) => { this.store.setTrack(this.track, 'tuning', strings); },
      setTempo: (b) => this.store.setMeta('tempo', b),
      meter: () => this.master() ?? { num: 4, den: 4 },
    }));
  }

  private insertTranscribed(bars: BeatData[][], asNew: boolean) {
    if (!bars.length) return;
    const mb = this.master() ?? { num: 4, den: 4 };
    if (asNew) {
      const at = this.cur.bar + 1;
      this.store.insertBars(at, bars.map(() => ({ num: mb.num, den: mb.den })), this.store.snap().tracks.map((_, ti) => (ti === this.track ? bars : undefined)));
      this.moveTo(at, 0);
    } else {
      this.store.t(() => {
        const s = this.store.snap();
        const need = this.cur.bar + bars.length - s.master.length;
        if (need > 0) this.store.insertBars(s.master.length, Array.from({ length: need }, () => ({ num: mb.num, den: mb.den })));
        bars.forEach((b, i) => this.store.setBar(this.track, this.cur.bar + i, b));
      });
    }
    toast(`Added ${bars.length} bar${bars.length > 1 ? 's' : ''} from audio`);
  }
}

function initials(n: string) { return n.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase(); }
function fmtTime(ms: number) { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
