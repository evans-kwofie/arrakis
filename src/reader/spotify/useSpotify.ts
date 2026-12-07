import { useEffect, useRef, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { SpotifyController, type SpotifySnapshot } from './SpotifyController';
export const spotifyClientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID?.trim() ?? '';
export const spotifyConfigured = /^[a-fA-F0-9]{32}$/.test(spotifyClientId);
const empty: SpotifySnapshot = { profile: null, remembered: false, connecting: false, restoring: false, playerStatus: 'idle', playback: null, playlists: [], morePlaylists: false, loadingPlaylists: false, busy: false, volume: .35, error: '' };
export function useSpotify() {
  const controller = useRef<SpotifyController | null>(null);
  const [state, setState] = useState<SpotifySnapshot>(empty);
  const desktop = isTauri();
  useEffect(() => {
    if (!desktop || !spotifyConfigured) return;
    const client = new SpotifyController(spotifyClientId, invoke, setState);
    controller.current = client; void client.restore();
    return () => { controller.current = null; client.dispose(); };
  }, [desktop]);
  return { state, controller, configured: spotifyConfigured, desktop };
}
