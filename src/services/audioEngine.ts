/**
 * Audio engine: playback is Shellbeats (mpv) via its daemon socket,
 * unless mini player mode is on — then a YouTube embed drives youtube
 * tracks and the daemon is kept paused so the two never fight. Local
 * tracks (downloaded files) always stay on the daemon; an embed cannot
 * play files. EQ maps to mpv af filters; there is no analyser feed, so
 * the visualizer honestly shows nothing.
 *
 * Also here: sponsorblock skipping, autoplay related songs at queue
 * end, the sleep timer pause, and MPRIS media controls (the Rust
 * side owns org.mpris.MediaPlayer2.unwalled; this engine pushes
 * state and applies controls from the shade / media keys /
 * playerctl). navigator.mediaSession is deliberately not used: the
 * real MPRIS player supersedes it, and registering both risks a
 * duplicate player in the shade and double-handled media keys.
 */
import { toast } from 'sonner';
import { usePlayerStore } from '../store/usePlayerStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  isLocalTrack,
  onMprisControl,
  onShellbeatsEvent,
  sbPause,
  sbPlay,
  sbResume,
  sbSeek,
  sbSetEq,
  sbStatus,
  sbVolume,
  searchTracks,
  updateMpris,
  videoIdOf,
  type MprisControl,
} from './platform';
import {
  parseSponsorSegments,
  segmentAt,
  segmentKey,
  sponsorCategoryLabel,
  sponsorSegmentsUrl,
  type SponsorSegment,
} from '../utils/sponsorblock';
import type { Track } from '../types/nuclear';

/** Commands the mounted EmbedPlayer accepts; registered by it. */
export interface EmbedController {
  load: (videoId: string, startSeconds: number) => void;
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number, isMuted: boolean) => void;
}

/**
 * Embed drives this track: mini player on, no local file to prefer,
 * and a real youtube id to embed.
 */
export function isEmbedActive(track: Track | null | undefined): boolean {
  if (!track) return false;
  if (!useSettingsStore.getState().miniPlayerMode) return false;
  return !isLocalTrack(track) && videoIdOf(track) !== '';
}

/** Daemon errors that mean youtube walled the stream, not a real fault. */
const WALL_ERROR = /login_required|sign[\s-]?in|not a bot|confirm you|403|forbidden/i;

class AudioEngine {
  private poll: ReturnType<typeof setInterval> | null = null;
  private sleepTick: ReturnType<typeof setInterval> | null = null;
  private position = 0;
  private hasTrack = false;
  private playToken = 0;
  private initialized = false;
  private embed: EmbedController | null = null;
  private sponsorFor: string | null = null;
  private sponsorSegments: SponsorSegment[] = [];
  private sponsorSkipped = new Set<string>();
  private sponsorFetching = false;
  private autoplaySeedUsedFor: string | null = null;
  private autoplayInFlight = false;
  private lastMprisAt = 0;
  private lastMprisSignature = '';
  /** Queue truly ended: report stopped, not a paused ghost track. */
  private mprisStopped = false;

  public init() {
    if (this.initialized) return;
    this.initialized = true;
    void onShellbeatsEvent((event) => {
      if (event?.event !== 'track-ended') return;
      this.hasTrack = false;
      // The daemon is paused while the embed drives; a stray ended
      // event must not advance the queue a second time.
      if (isEmbedActive(usePlayerStore.getState().currentTrack)) return;
      this.handleTrackEnded();
    }).catch(() => {});
    this.startSleepTick();
    this.setupMpris();
  }

  /** EmbedPlayer registers itself here while mounted. */
  public registerEmbed(controller: EmbedController | null) {
    this.embed = controller;
  }

  // ---------------------------------------------------------- sleep timer

  private startSleepTick() {
    if (this.sleepTick) return;
    this.sleepTick = setInterval(() => {
      const state = usePlayerStore.getState();
      if (state.sleepEndsAt === null) return;
      if (Date.now() < state.sleepEndsAt) return;
      state.setSleepTimer(null);
      // Store pause flows through PlayerBar to daemon or embed alike.
      state.pause();
      toast.info('sleep timer ended — paused');
    }, 1000);
  }

  // ---------------------------------------------------------- mpris

  private setupMpris() {
    void onMprisControl((control) => this.handleMprisControl(control)).catch(
      () => {},
    );
    // One subscription covers track change, play/pause (incl. sleep
    // timer), seek, queue end and the daemon/embed position ticks;
    // pushMpris throttles position-only updates to <=1/sec.
    usePlayerStore.subscribe((state, prev) => {
      if (state.isPlaying && !prev.isPlaying) this.mprisStopped = false;
      if (
        state.currentTrack?.id !== prev.currentTrack?.id ||
        state.isPlaying !== prev.isPlaying ||
        state.currentTime !== prev.currentTime ||
        state.duration !== prev.duration ||
        state.volume !== prev.volume ||
        state.currentIndex !== prev.currentIndex
      ) {
        this.pushMpris(false);
      }
    });
    this.pushMpris(true);
  }

  /**
   * Push current store state to the mpris player. Signature changes
   * (track/status/duration) go immediately; position-only pushes are
   * throttled to one per second so the bus is never spammed.
   */
  private pushMpris(force: boolean, positionOverride?: number) {
    const state = usePlayerStore.getState();
    const track = state.currentTrack;
    const status = !track || this.mprisStopped
      ? 'stopped'
      : state.isPlaying
        ? 'playing'
        : 'paused';
    const duration = state.duration || track?.duration || 0;
    const signature = `${track?.id ?? ''}|${status}|${Math.round(duration)}`;
    const now = Date.now();
    if (!force && signature === this.lastMprisSignature && now - this.lastMprisAt < 1000) {
      return;
    }
    this.lastMprisAt = now;
    this.lastMprisSignature = signature;
    void updateMpris({
      title: track?.title ?? null,
      artist: track?.artist ?? null,
      album: track?.album || null,
      artworkUrl:
        track?.thumbnail && /^https?:\/\//.test(track.thumbnail)
          ? track.thumbnail
          : null,
      durationSeconds: duration,
      positionSeconds: Math.max(0, positionOverride ?? state.currentTime),
      status,
      canNext:
        state.repeatMode !== 'off' ||
        state.currentIndex < state.queue.length - 1,
      canPrevious: state.currentIndex > 0 || state.currentTime > 3,
      volume: state.isMuted ? 0 : state.volume,
    });
  }

  /**
   * Controls from the shade / media keys / playerctl. Store changes
   * flow through PlayerBar's effects to daemon or embed alike, so
   * this works for streamed, downloaded, local and embed playback.
   * stop = pause + back to 0 (track and queue kept, play resumes).
   * raise is handled in Rust; quit is ignored on purpose.
   */
  private handleMprisControl(control: MprisControl) {
    const store = usePlayerStore.getState();
    const seekTo = (seconds: number) => {
      const duration = store.duration || store.currentTrack?.duration || 0;
      const target = Math.max(
        0,
        duration > 0 ? Math.min(seconds, duration) : seconds,
      );
      store.seek(target);
      this.seek(target);
    };
    switch (control.action) {
      case 'play':
        if (store.currentTrack) store.resume();
        else store.togglePlay();
        break;
      case 'pause':
        store.pause();
        break;
      case 'toggle':
        store.togglePlay();
        break;
      case 'next':
        store.nextTrack();
        break;
      case 'previous':
        store.prevTrack();
        break;
      case 'stop':
        store.pause();
        seekTo(0);
        break;
      case 'seek':
        seekTo(store.currentTime + (control.offsetSeconds ?? 0));
        break;
      case 'set-position':
        if (typeof control.positionSeconds === 'number') {
          seekTo(control.positionSeconds);
        }
        break;
      case 'volume':
        if (typeof control.volume === 'number') {
          store.setVolume(control.volume);
        }
        break;
      default:
        break;
    }
    this.pushMpris(true);
  }

  // ---------------------------------------------------------- sponsorblock

  /** Fetch segments for a youtube track; fails silently, like mobile. */
  private loadSponsorSegments(track: Track) {
    const videoId = videoIdOf(track);
    this.sponsorSegments = [];
    this.sponsorSkipped = new Set();
    this.sponsorFor = videoId || null;
    if (!videoId || isLocalTrack(track)) return;
    if (!useSettingsStore.getState().sponsorBlock) return;
    this.sponsorFetching = true;
    void fetch(sponsorSegmentsUrl(videoId))
      .then(async (res) => {
        if (!res.ok) return;
        const segments = parseSponsorSegments(await res.json());
        // Only keep them if this is still the track they belong to.
        if (this.sponsorFor === videoId) this.sponsorSegments = segments;
      })
      .catch(() => {})
      .finally(() => {
        this.sponsorFetching = false;
      });
  }

  /**
   * If `position` sits inside a sponsor segment, seek past it once and
   * say so. Shared by the daemon poll and the embed time updates.
   */
  public checkSponsorSegment(position: number, seekTo: (seconds: number) => void) {
    const state = usePlayerStore.getState();
    const track = state.currentTrack;
    if (!track || isLocalTrack(track)) return;
    if (!useSettingsStore.getState().sponsorBlock) return;
    const videoId = videoIdOf(track);
    if (!videoId) return;
    if (this.sponsorFor !== videoId) {
      // Toggled on mid-track, or a track change the engine missed.
      if (!this.sponsorFetching) this.loadSponsorSegments(track);
      return;
    }
    const seg = segmentAt(this.sponsorSegments, position);
    if (!seg) return;
    const key = segmentKey(seg);
    if (this.sponsorSkipped.has(key)) return;
    this.sponsorSkipped.add(key);
    seekTo(seg.end);
    state.setCurrentTime(seg.end);
    this.pushMpris(true, seg.end);
    toast.info(`skipped ${sponsorCategoryLabel(seg.category)}`);
  }

  // ---------------------------------------------------------- queue end

  /**
   * One track ended (daemon event or embed state). Repeat modes take
   * precedence; autoplay only steps in when the queue would stop.
   */
  public handleTrackEnded() {
    const state = usePlayerStore.getState();
    if (state.repeatMode === 'one' && state.currentTrack) {
      if (isEmbedActive(state.currentTrack)) {
        this.embed?.seek(0);
        this.embed?.play();
        state.setCurrentTime(0);
      } else {
        void this.playTrack(state.currentTrack);
      }
      return;
    }
    const atQueueEnd =
      state.queue.length === 0 || state.currentIndex >= state.queue.length - 1;
    if (state.repeatMode === 'off' && atQueueEnd && state.currentTrack) {
      if (this.maybeAutoplay(state.currentTrack)) return;
    }
    state.nextTrack();
    if (!usePlayerStore.getState().isPlaying) {
      this.mprisStopped = true;
      this.pushMpris(true);
    }
  }

  /**
   * Queue ended: fetch related songs once for this seed track and keep
   * playing. Mobile seeds from youtube's radio playlist; the daemon
   * only offers search, so seed search with artist + title instead.
   * Returns true when an autoplay attempt is under way.
   */
  private maybeAutoplay(seed: Track): boolean {
    if (!useSettingsStore.getState().autoplayRelated) return false;
    if (isLocalTrack(seed) || !videoIdOf(seed)) return false;
    if (this.autoplayInFlight) return true;
    if (this.autoplaySeedUsedFor === seed.id) return false;
    this.autoplaySeedUsedFor = seed.id;
    this.autoplayInFlight = true;
    const query = `${seed.artist} ${seed.title}`.trim();
    void searchTracks(query, 15)
      .then((results) => {
        const state = usePlayerStore.getState();
        const known = new Set<string>([
          ...state.queue.map((item) => item.track.id),
          ...useLibraryStore.getState().history.map((t) => t.id),
          seed.id,
        ]);
        const fresh = results
          .filter((t) => !known.has(t.id) && !isLocalTrack(t) && videoIdOf(t))
          .slice(0, 10);
        if (fresh.length > 0 && state.appendAutoplay(fresh)) {
          toast.info('autoplay added related songs');
        } else {
          // Nothing related came back; stop honestly, no retry loop.
          this.mprisStopped = true;
          state.pause();
          this.pushMpris(true);
          toast.info('autoplay found nothing related — stopping here');
        }
      })
      .catch(() => {
        this.mprisStopped = true;
        usePlayerStore.getState().pause();
        this.pushMpris(true);
        toast.info('autoplay could not load related songs — stopping here');
      })
      .finally(() => {
        this.autoplayInFlight = false;
      });
    return true;
  }

  // ---------------------------------------------------------- daemon poll

  private startPolling() {
    if (this.poll) return;
    this.poll = setInterval(() => {
      const state = usePlayerStore.getState();
      // Embed owns the clock while it drives; polling the paused
      // daemon would fight its time updates.
      if (isEmbedActive(state.currentTrack)) return;
      void sbStatus()
        .then((st) => {
          const current = usePlayerStore.getState();
          if (!current.currentTrack) return;
          if (isEmbedActive(current.currentTrack)) return;
          if (typeof st.position === 'number') {
            this.position = st.position;
            current.setCurrentTime(st.position);
            this.checkSponsorSegment(st.position, (seconds) => {
              this.position = seconds;
              void sbSeek(seconds, true).catch(() => {});
            });
          }
          if (st.duration && st.duration > 0) current.setDuration(st.duration);
          if ((st.position ?? 0) > 0 || (st.duration ?? 0) > 0) {
            current.setIsBuffering(false);
          }
          if (st.has_track === false && this.hasTrack) {
            this.hasTrack = false;
          }
        })
        .catch(() => {});
    }, 500);
  }

  // ---------------------------------------------------------- playback

  public async playTrack(track: Track) {
    this.init();
    const token = ++this.playToken;
    const state = usePlayerStore.getState();
    state.setPlaybackError(null);
    state.setIsBuffering(true);
    useLibraryStore.getState().addToHistory(track);
    this.loadSponsorSegments(track);
    this.mprisStopped = false;
    this.pushMpris(true);

    if (isEmbedActive(track)) {
      // Daemon stays paused; EmbedPlayer loads the video itself and
      // also reacts to this call for repeat-one style replays.
      this.hasTrack = false;
      void sbPause(true).catch(() => {});
      const startAt =
        state.currentTrack?.id === track.id ? state.currentTime : 0;
      this.embed?.load(videoIdOf(track), startAt);
      return;
    }

    // Switching back from embed: keep the place the embed reached.
    const resumeAt =
      state.currentTrack?.id === track.id &&
      useSettingsStore.getState().miniPlayerMode === false &&
      state.currentTime > 1
        ? state.currentTime
        : 0;
    try {
      await sbPlay(track);
      if (token !== this.playToken) return;
      this.hasTrack = true;
      this.position = resumeAt;
      if (resumeAt > 0) void sbSeek(resumeAt, true).catch(() => {});
      const { volume, isMuted, eqBands } = usePlayerStore.getState();
      await sbVolume(volume, isMuted).catch(() => {});
      await sbSetEq([...eqBands]).catch(() => {});
      this.startPolling();
    } catch (err: any) {
      if (token !== this.playToken) return;
      const current = usePlayerStore.getState();
      current.setIsBuffering(false);
      const message = `${err?.message || err}`;
      current.setPlaybackError(`shellbeats could not play this track: ${message}`);
      current.pause();
      this.pushMpris(true);
      // Youtube walled the stream: offer the embed, which plays by
      // youtube's own rules, instead of leaving a dead track.
      if (
        WALL_ERROR.test(message) &&
        !isLocalTrack(track) &&
        videoIdOf(track) &&
        !useSettingsStore.getState().miniPlayerMode
      ) {
        toast.info('youtube walled this one — the mini player might get through', {
          duration: 12000,
          action: {
            label: 'try mini player',
            onClick: () => {
              useSettingsStore.getState().setMiniPlayerMode(true);
              const player = usePlayerStore.getState();
              player.setPlaybackError(null);
              player.resume();
            },
          },
        });
      }
    }
  }

  public pause() {
    const state = usePlayerStore.getState();
    this.pushMpris(true);
    if (isEmbedActive(state.currentTrack)) {
      this.embed?.pause();
      return;
    }
    void sbPause(true).catch(() => {});
  }

  public async resume() {
    this.init();
    const state = usePlayerStore.getState();
    this.mprisStopped = false;
    this.pushMpris(true);
    if (isEmbedActive(state.currentTrack)) {
      if (this.embed) {
        this.embed.play();
      } else if (state.currentTrack) {
        // EmbedPlayer is still mounting; it autoplays on load.
        await this.playTrack(state.currentTrack);
      }
      return;
    }
    if (!this.hasTrack && state.currentTrack) {
      await this.playTrack(state.currentTrack);
      return;
    }
    await sbResume().catch(() => {});
    this.startPolling();
  }

  public seek(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    const target = Math.max(0, seconds);
    this.position = target;
    if (isEmbedActive(usePlayerStore.getState().currentTrack)) {
      this.embed?.seek(target);
    } else {
      void sbSeek(target, true).catch(() => {});
    }
    this.pushMpris(true, target);
  }

  public setVolume(volume: number, isMuted: boolean) {
    if (isEmbedActive(usePlayerStore.getState().currentTrack)) {
      this.embed?.setVolume(volume, isMuted);
      return;
    }
    void sbVolume(volume, isMuted).catch(() => {});
  }

  public updateEqGains(gains: [number, number, number, number, number]) {
    // The embed bypasses mpv, so EQ genuinely cannot apply there;
    // the modal says so instead of pretending.
    if (isEmbedActive(usePlayerStore.getState().currentTrack)) return;
    void sbSetEq([...gains]).catch(() => {});
  }

  public getCurrentTime(): number {
    return this.position;
  }

  /** No analyser feed from mpv; zeros, never faked. */
  public getVisualizerData(): Uint8Array {
    return new Uint8Array(64);
  }
}

export const audioEngine = new AudioEngine();
