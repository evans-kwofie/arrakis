export type SpotifyTrack = { uri: string; name: string; artists: { name: string }[]; album: { name: string; images: { url: string }[] } };
export type SpotifyPlayback = { paused: boolean; position: number; duration: number; track_window: { current_track: SpotifyTrack }; disallows?: { skipping_prev?: boolean; skipping_next?: boolean; seeking?: boolean; pausing?: boolean; resuming?: boolean } };
type Events = {
  ready: { device_id: string }; not_ready: { device_id: string }; player_state_changed: SpotifyPlayback | null;
  initialization_error: { message: string }; authentication_error: { message: string }; account_error: { message: string }; playback_error: { message: string }; autoplay_failed: null;
};
export interface SpotifyPlayer {
  addListener<E extends keyof Events>(event: E, callback: (data: Events[E]) => void): boolean;
  connect(): Promise<boolean>; disconnect(): void; activateElement(): Promise<void>;
  pause(): Promise<void>; resume(): Promise<void>; togglePlay(): Promise<void>;
  nextTrack(): Promise<void>; previousTrack(): Promise<void>; seek(position: number): Promise<void>;
  setVolume(volume: number): Promise<void>; getCurrentState(): Promise<SpotifyPlayback | null>;
}
export type SpotifySDK = { Player: new (options: { name: string; volume: number; getOAuthToken: (callback: (token: string) => void) => void }) => SpotifyPlayer };
declare global { interface Window { Spotify?: SpotifySDK; onSpotifyWebPlaybackSDKReady?: () => void } }
let loading: Promise<SpotifySDK> | undefined;
export function loadSpotifySdk(): Promise<SpotifySDK> {
  if (window.Spotify) return Promise.resolve(window.Spotify);
  if (loading) return loading;
  loading = new Promise<SpotifySDK>((resolve, reject) => {
    const script = document.createElement("script");
    const previous = window.onSpotifyWebPlaybackSDKReady;
    const timer = window.setTimeout(() => fail(), 15000);
    function cleanup() { clearTimeout(timer); window.onSpotifyWebPlaybackSDKReady = previous; }
    function fail() { cleanup(); script.remove(); reject(new Error("Couldn’t load Spotify’s player. Check your connection and retry.")); }
    window.onSpotifyWebPlaybackSDKReady = () => { cleanup(); if (window.Spotify) resolve(window.Spotify); else fail(); previous?.(); };
    script.src = "https://sdk.scdn.co/spotify-player.js";
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  }).catch((error) => { loading = undefined; throw error; });
  return loading;
}

export function spotifyUri(input: string): string | undefined {
  const value = input.trim();
  if (/^spotify:(track|album|playlist):[A-Za-z0-9]{22}$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "open.spotify.com") return;
    const path = url.pathname.replace(/^\/intl-[^/]+/, "").replace(/^\/embed/, "");
    const match = /^\/(track|album|playlist)\/([A-Za-z0-9]{22})\/?$/.exec(path);
    return match ? `spotify:${match[1]}:${match[2]}` : undefined;
  } catch { return; }
}
export function spotifyTrackUrl(uri: string): string | undefined {
  const valid = spotifyUri(uri);
  return valid ? `https://open.spotify.com/${valid.split(':').slice(1).join('/')}` : undefined;
}
