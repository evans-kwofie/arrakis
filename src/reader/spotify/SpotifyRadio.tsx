import { FormEvent, useEffect, useRef, useState } from 'react';
import { PlayIcon } from '@phosphor-icons/react/dist/icons/Play';
import { PauseIcon } from '@phosphor-icons/react/dist/icons/Pause';
import { SkipBackIcon } from '@phosphor-icons/react/dist/icons/SkipBack';
import { SkipForwardIcon } from '@phosphor-icons/react/dist/icons/SkipForward';
import { ArrowsOutSimpleIcon } from '@phosphor-icons/react/dist/icons/ArrowsOutSimple';
import { ArrowsInSimpleIcon } from '@phosphor-icons/react/dist/icons/ArrowsInSimple';
import { SpotifyLogoIcon } from '@phosphor-icons/react/dist/icons/SpotifyLogo';
import { openUrl } from '@tauri-apps/plugin-opener';
import { isTauri } from '@tauri-apps/api/core';
import { spotifyTrackUrl } from './spotifySdk';
import type { useSpotify } from './useSpotify';
import './SpotifyRadio.css';
type Connection = ReturnType<typeof useSpotify>;

export function SpotifyAccountPanel({ spotify, onPlay }: { spotify: Connection; onPlay: (uri: string) => void }) {
  const { state, configured, desktop, controller } = spotify;
  const [url, setUrl] = useState('');
  const playable = state.playerStatus === 'ready' && !state.busy;
  function submit(event: FormEvent) { event.preventDefault(); onPlay(url); }
  return <section className="spotify-account" aria-label="Spotify account">
    {!configured ? <p>Spotify connection isn’t configured in this build yet.</p> : !desktop ? <p>Open the Arrakis desktop app to connect Spotify.</p> : state.restoring ? <p role="status">Restoring your Spotify connection…</p> : !state.profile ? <>
      <strong>Your music, alongside your book.</strong>
      <p>Connect your Spotify Premium account to listen in Arrakis. You’ll sign in securely in your browser, then return here.</p>
      <button className="spotify-primary" onClick={() => void controller.current?.connect()} disabled={state.connecting || state.busy}>{state.connecting ? 'Waiting for Spotify…' : 'Connect Spotify'}</button>
      {state.connecting && <button onClick={() => void controller.current?.cancel()}>Cancel connection</button>}
    </> : <>
      <div className="spotify-account-heading"><span><SpotifyLogoIcon size={20} aria-hidden="true" /><strong>{state.profile.name}</strong></span><button onClick={() => void controller.current?.disconnect()} disabled={state.busy}>Disconnect</button></div>
      {!state.remembered && <p>Connected for this session. Secure sign-in storage is unavailable on this device.</p>}
      {state.profile.premium === false ? <p>Spotify Premium is required to listen inside Arrakis.</p> : <>
        <p role="status">{state.playerStatus === 'ready' ? 'Ready to play in Arrakis.' : state.playerStatus === 'loading' ? 'Connecting your player…' : 'Your account is connected. The player needs to reconnect.'}</p>
        {(state.playerStatus === 'unavailable' || state.playerStatus === 'idle') && <button onClick={() => void controller.current?.startPlayer()}>Reconnect player</button>}
        <div className="spotify-playlist-heading"><small>YOUR PLAYLISTS</small><button onClick={() => void controller.current?.loadPlaylists()} disabled={state.loadingPlaylists}>Refresh</button></div>
        <div className="spotify-playlists">{state.playlists.map(list => <button key={list.id} onClick={() => onPlay(list.uri)} disabled={!playable}><PlayIcon size={14} aria-hidden="true" /><span>{list.name}</span></button>)}</div>
        {state.loadingPlaylists ? <p role="status">Loading playlists…</p> : !state.playlists.length && <p>No playlists loaded. You can also paste a track, album or playlist link below.</p>}
        {state.morePlaylists && <button onClick={() => void controller.current?.loadPlaylists(true)} disabled={state.loadingPlaylists}>Load more playlists</button>}
        <form onSubmit={submit}><label htmlFor="spotify-selection">PLAY A SPOTIFY LINK</label><div><input id="spotify-selection" value={url} onChange={event => setUrl(event.target.value)} placeholder="Paste a track, album or playlist link" /><button disabled={!playable || !url.trim()} type="submit">Play</button></div></form>
      </>}
    </>}
    {state.error && <p className="spotify-error" role="alert">{state.error}</p>}
  </section>;
}
const timestamp = (milliseconds: number) => `${Math.floor(milliseconds / 60000)}:${String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0')}`;

export function SpotifyPlayerDock({ spotify, notice, onClose, onOpen }: { spotify: Connection; notice?: string; onClose: () => void; onOpen: () => void }) {
  const { state, controller } = spotify;
  const [collapsed, setCollapsed] = useState(false);
  const [position, setPosition] = useState(0);
  const [seeking, setSeeking] = useState(false);
  const [linkError, setLinkError] = useState('');
  const bubble = useRef<HTMLButtonElement>(null), minimize = useRef<HTMLButtonElement>(null);
  const playback = state.playback, track = playback?.track_window.current_track;
  const paused = !playback || playback.paused;
  const ready = state.playerStatus === 'ready';
  const duration = playback?.duration ?? 0;
  const trackUrl = track ? spotifyTrackUrl(track.uri) : undefined;
  useEffect(() => {
    if (seeking) return;
    const started = Date.now(), initial = playback?.position ?? 0;
    const update = () => setPosition(Math.min(duration, initial + (paused ? 0 : Date.now() - started)));
    update(); if (paused) return;
    const timer = window.setInterval(update, 1000); return () => clearInterval(timer);
  }, [playback, duration, paused, seeking]);
  function resize(next: boolean) { setCollapsed(next); requestAnimationFrame(() => (next ? bubble : minimize).current?.focus()); }
  async function openTrack() {
    if (!trackUrl) return;
    try { if (isTauri()) await openUrl(trackUrl); else window.open(trackUrl, '_blank', 'noopener,noreferrer'); }
    catch { setLinkError('Couldn’t open this track on Spotify.'); }
  }
  return <aside className={`spotify-premium-dock ${collapsed ? 'is-collapsed' : ''}`} aria-label="Spotify player">
    {collapsed ? <button ref={bubble} className="reading-radio-bubble" onClick={() => resize(false)} aria-label="Expand Spotify player" aria-expanded="false" title={track ? `${track.name} — ${paused ? 'paused' : 'playing'}` : 'Open Spotify player'}>
      {paused ? <PauseIcon size={23} aria-hidden="true" /> : <SpotifyLogoIcon size={26} aria-hidden="true" />}<span><ArrowsOutSimpleIcon size={12} aria-hidden="true" /></span>
    </button> : <>
      <header><button onClick={onOpen}><SpotifyLogoIcon size={16} aria-hidden="true" />Spotify</button><span><button ref={minimize} onClick={() => resize(true)} aria-label="Minimize Spotify player" title="Minimize without stopping music"><ArrowsInSimpleIcon size={16} /></button><button onClick={onClose} aria-label="Close Spotify player">×</button></span></header>
      <div className="spotify-track">{track?.album.images[0] && <img src={track.album.images[0].url} alt={`${track.album.name} album cover`} />}
        <div>{trackUrl ? <a href={trackUrl} onClick={event => { event.preventDefault(); void openTrack(); }}>{track?.name}</a> : <strong>{state.busy ? 'Starting your music…' : 'Choose your music'}</strong>}<small>{track?.artists.map(artist => artist.name).join(', ') ?? 'Spotify Premium'}</small></div>
      </div>
      <div className="spotify-transport"><button disabled={!ready || !playback || !!playback.disallows?.skipping_prev} onClick={() => void controller.current?.control('previous')} aria-label="Previous Spotify track"><SkipBackIcon size={19} /></button><button className="spotify-toggle" disabled={!ready || !playback || (paused ? playback.disallows?.resuming : playback.disallows?.pausing)} onClick={() => void controller.current?.control('toggle')} aria-label={paused ? 'Play Spotify' : 'Pause Spotify'}>{paused ? <PlayIcon size={22} weight="fill" /> : <PauseIcon size={22} weight="fill" />}</button><button disabled={!ready || !playback || !!playback.disallows?.skipping_next} onClick={() => void controller.current?.control('next')} aria-label="Next Spotify track"><SkipForwardIcon size={19} /></button></div>
      <label className="spotify-progress"><span>{timestamp(position)}</span><input type="range" aria-label="Spotify track position" min="0" max={duration || 1} step="1000" value={position} disabled={!ready || !duration || !!playback?.disallows?.seeking} onChange={event => { setSeeking(true); setPosition(Number(event.target.value)); }} onPointerUp={event => { void controller.current?.control('seek', Number(event.currentTarget.value)); setSeeking(false); }} onKeyUp={event => { if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(event.key)) { void controller.current?.control('seek', Number(event.currentTarget.value)); setSeeking(false); } }} onBlur={() => { if (seeking) { void controller.current?.control('seek', position); setSeeking(false); } }} /><span>{timestamp(duration)}</span></label>
      <label className="spotify-volume">Volume<input type="range" aria-label="Spotify volume" min="0" max="1" step="0.05" value={state.volume} disabled={!ready} onChange={event => void controller.current?.control('volume', Number(event.target.value))} /></label>
      {(state.error || linkError) && <p className="spotify-error" role="alert">{state.error || linkError}</p>}
      {notice && <p role="status">{notice}</p>}
    </>}
  </aside>;
}
