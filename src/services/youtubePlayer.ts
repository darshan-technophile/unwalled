/**
 * YouTube IFrame Player service.
 *
 * Follows the official Google IFrame Player API pattern:
 * 1. Load https://www.youtube.com/iframe_api asynchronously
 * 2. Define window.onYouTubeIframeAPIReady global callback
 * 3. Create YT.Player inside that callback
 * 4. Queue all API calls until the player reports onReady
 */

type PlayerCall = () => void;

let ytPlayer: any = null;
let apiReady = false;
let playerReady = false;
let apiLoadPromise: Promise<void> | null = null;
let apiLoadResolve: (() => void) | null = null;
let callQueue: PlayerCall[] = [];
let stateChangeListeners: ((state: number) => void)[] = [];

/** Load the IFrame Player API script once. */
function loadApiScript(): Promise<void> {
  if (apiLoadPromise) return apiLoadPromise;
  if ((window as any).YT && (window as any).YT.Player) {
    apiReady = true;
    if (apiLoadResolve) apiLoadResolve();
    return Promise.resolve();
  }

  apiLoadPromise = new Promise((resolve) => {
    apiLoadResolve = resolve;
  });

  const tag = document.createElement('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  const first = document.getElementsByTagName('script')[0];
  if (first?.parentNode) first.parentNode.insertBefore(tag, first);

  (window as any).onYouTubeIframeAPIReady = () => {
    apiReady = true;
    if (apiLoadResolve) apiLoadResolve();
    // Create player for any queued element
    processQueue();
  };

  return apiLoadPromise;
}

function processQueue() {
  const queue = callQueue.splice(0, callQueue.length);
  queue.forEach((fn) => fn());
}

/** Run a call once the player is ready; otherwise queue it. */
function whenReady(fn: PlayerCall) {
  if (playerReady && ytPlayer) {
    fn();
  } else {
    callQueue.push(fn);
  }
}

export const youtubePlayer = {
  /** Initialize the API script. Call once at app bootstrap. */
  async init() {
    await loadApiScript();
  },

  /** Create (or reuse) the YT.Player instance for the given element id. */
  create(elementId: string, videoId: string | null, autoplay: boolean) {
    const win = window as any;
    // If player already exists, just load the new video
    if (ytPlayer) {
      if (videoId) {
        ytPlayer.loadVideoById(videoId);
        if (autoplay) ytPlayer.playVideo();
        else ytPlayer.pauseVideo();
      }
      return;
    }
    // If API not loaded yet, queue until API is ready
    if (!apiReady || !win.YT || !win.YT.Player) {
      callQueue.push(() => this.create(elementId, videoId, autoplay));
      return;
    }
    // API is ready - create the player
    ytPlayer = new win.YT.Player(elementId, {
        height: '100%',
        width: '100%',
        videoId: videoId || '',
        playerVars: {
          autoplay: autoplay ? 1 : 0,
          controls: 1,
          modestbranding: 1,
          rel: 0,
          showinfo: 0,
          fs: 0,
          disablekb: 1,
          playsinline: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: any) => {
            playerReady = true;
            processQueue();
            if (videoId && autoplay) event.target.playVideo();
          },
          onStateChange: (event: any) => {
            stateChangeListeners.forEach((cb) => cb(event.data));
          },
          onError: (event: any) => {
            console.warn('YouTube player error:', event.data);
          },
        },
      });
    },

  onStateChange(cb: (state: number) => void) {
    stateChangeListeners.push(cb);
  },

  loadVideo(videoId: string, autoplay: boolean) {
    whenReady(() => {
      if (!ytPlayer) return;
      ytPlayer.loadVideoById(videoId);
      if (autoplay) ytPlayer.playVideo();
      else ytPlayer.pauseVideo();
    });
  },

  play() {
    whenReady(() => ytPlayer?.playVideo());
  },

  pause() {
    whenReady(() => ytPlayer?.pauseVideo());
  },

  seekTo(seconds: number) {
    whenReady(() => ytPlayer?.seekTo(seconds, true));
  },

  setVolume(volume: number) {
    whenReady(() => ytPlayer?.setVolume(Math.round(volume * 100)));
  },

  getVideoId() {
    return ytPlayer ? ytPlayer.getVideoId() : null;
  },

  isReady() {
    return playerReady && !!ytPlayer;
  },

  destroy() {
    if (ytPlayer) {
      ytPlayer.destroy();
      ytPlayer = null;
      playerReady = false;
    }
  },
};
