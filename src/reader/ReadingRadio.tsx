import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowsOutSimpleIcon } from "@phosphor-icons/react/dist/icons/ArrowsOutSimple";
import { ArrowsInSimpleIcon } from "@phosphor-icons/react/dist/icons/ArrowsInSimple";
import { PauseIcon } from "@phosphor-icons/react/dist/icons/Pause";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useSpotify } from "./spotify/useSpotify";
import { SpotifyAccountPanel, SpotifyPlayerDock } from "./spotify/SpotifyRadio";
import "./ReadingRadio.css";
import { watchExternalAudio, type AudioActivity } from "./audioFocus";

type YouTubeTarget = { provider: "youtube"; kind: "video" | "playlist"; id: string };
type RadioTarget = YouTubeTarget;
type Station = RadioTarget & { key: string; name: string; source: string; mood: string };

const STATIONS: Station[] = [
  { key: "lofi", provider: "youtube", kind: "video", id: "lTRiuFIWV54", name: "Lo-fi focus", source: "Lofi Girl", mood: "Steady, wordless beats" },
  { key: "jazz", provider: "youtube", kind: "video", id: "CBSlu_VMS9U", name: "Late café", source: "Lofi Girl", mood: "Soft jazz and warm rhythm" },
  { key: "classical", provider: "youtube", kind: "video", id: "hXmE90Lk5PQ", name: "Morning classical", source: "Calm Classics", mood: "Peaceful piano and strings" },
];

function parseYouTubeUrl(input: string): YouTubeTarget | undefined {
  const value = input.trim();
  if (/^[\w-]{11}$/.test(value)) return { provider: "youtube", kind: "video", id: value };
  try {
    const url = new URL(value.startsWith("http") ? value : `https://${value}`);
    const host = url.hostname.replace(/^www\./, "");
    if (!["youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) return;
    const playlist = url.searchParams.get("list");
    const path = url.pathname.split("/").filter(Boolean);
    if (playlist) return /^[\w-]+$/.test(playlist) ? { provider: "youtube", kind: "playlist", id: playlist } : undefined;
    const video = host === "youtu.be" ? path[0] : url.searchParams.get("v") ?? (["embed", "shorts", "live"].includes(path[0]) ? path[1] : undefined);
    return video && /^[\w-]{11}$/.test(video) ? { provider: "youtube", kind: "video", id: video } : undefined;
  } catch {
    return;
  }
}

function embedUrl(target: RadioTarget) {
  const parameters = new URLSearchParams({ autoplay: "1", playsinline: "1", rel: "0" });
  if (target.kind === "playlist") parameters.set("list", target.id);
  if (window.location.origin.startsWith("http")) parameters.set("origin", window.location.origin);
  const path = target.kind === "playlist" ? "videoseries" : target.id;
  return `https://www.youtube.com/embed/${path}?${parameters}`;
}

function watchUrl(target: RadioTarget) {
  return target.kind === "playlist" ? `https://www.youtube.com/playlist?list=${encodeURIComponent(target.id)}` : `https://www.youtube.com/watch?v=${encodeURIComponent(target.id)}`;
}

export function ReadingRadio({ open, onClose, onOpen }: { open: boolean; onClose: () => void; onOpen: () => void }) {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [provider, setProvider] = useState<"spotify" | "youtube">("spotify");
  const spotify = useSpotify();
  const [showSpotifyDock, setShowSpotifyDock] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const expandButton = useRef<HTMLButtonElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  const [station, setStation] = useState<Station>();
  const [customUrl, setCustomUrl] = useState("");
  const [customTarget, setCustomTarget] = useState<RadioTarget>();
  const [inputError, setInputError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [audioNotice, setAudioNotice] = useState("");
  const [suspended, setSuspended] = useState(false);
  const target = customTarget ?? station;
  const source = "YouTube";
  const src = useMemo(() => target && online && !suspended ? embedUrl(target) : "", [online, suspended, target]);

  useEffect(() => { setActionMessage(""); }, [src]);
  useEffect(() => { if (!spotify.state.profile) setShowSpotifyDock(false); }, [spotify.state.profile]);
  const youtubePlaying = !!target && online && !suspended && !collapsed;
  const spotifyPlaying = !!spotify.state.playback && !spotify.state.playback.paused;
  useEffect(() => {
    if (!isTauri() || (!youtubePlaying && !spotifyPlaying)) return;
    setAudioNotice("");
    return watchExternalAudio(
      () => invoke<AudioActivity>("external_audio_activity"),
      () => {
        setAudioNotice("Radio paused because another app is playing audio. Pause that audio, then resume here.");
        setSuspended(true);
        if (spotifyPlaying) void spotify.controller.current?.pauseForExternalAudio();
      },
    );
  }, [youtubePlaying, spotifyPlaying, spotify.controller]);

  async function openExternal(url: string) {
    setActionMessage("");
    try {
      if (isTauri()) await openUrl(url);
      else window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      setActionMessage("Couldn’t open the music service. Try again or copy the link.");
    }
  }

  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      if (!navigator.onLine) setSuspended(true);
    };
    const visibility = () => { if (document.hidden && target?.provider === "youtube") setSuspended(true); };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [target?.provider]);

  function resizePlayer(nextCollapsed: boolean) {
    if (nextCollapsed) onClose();
    setCollapsed(nextCollapsed);
    requestAnimationFrame(() => (nextCollapsed ? expandButton : collapseButton).current?.focus());
  }

  // Each way of restarting playback clears the pause notice in the same render,
  // rather than waiting for the audio watcher's effect to clear it afterwards.
  function resume() {
    spotify.controller.current?.stopPlayback();
    setShowSpotifyDock(false);
    setCollapsed(false);
    setSuspended(false);
    setAudioNotice("");
  }

  function choose(next: Station) {
    spotify.controller.current?.stopPlayback();
    setShowSpotifyDock(false);
    setStation(next);
    setCollapsed(false);
    setCustomTarget(undefined);
    setInputError("");
    setSuspended(false);
    setAudioNotice("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseYouTubeUrl(customUrl);
    if (!parsed) return setInputError("Paste a valid YouTube video or playlist link.");
    spotify.controller.current?.stopPlayback();
    setShowSpotifyDock(false);
    setCustomTarget(parsed);
    setCollapsed(false);
    setStation(undefined);
    setInputError("");
    setSuspended(false);
    setAudioNotice("");
  }

  async function playSpotify(uri: string) {
    setSuspended(true);
    setShowSpotifyDock(true);
    onClose();
    await spotify.controller.current?.play(uri);
  }
  function selectProvider(next: "spotify" | "youtube") {
    setProvider(next); setCustomUrl(""); setInputError("");
    if (next === "spotify" && spotify.state.profile && spotify.state.profile.premium !== false && spotify.state.playerStatus === "idle") void spotify.controller.current?.startPlayer();
  }
  if (!open && !target && !showSpotifyDock) return null;

  return <>
    {showSpotifyDock && spotify.state.profile && <SpotifyPlayerDock spotify={spotify} notice={audioNotice} onOpen={() => { selectProvider("spotify"); onOpen(); }} onClose={() => { spotify.controller.current?.stopPlayback(); setShowSpotifyDock(false); }} />}
    {target && online && !suspended && <aside className={`reading-radio-dock ${collapsed ? "is-collapsed" : ""}`} aria-label="Reading Radio player">
      {/* Unload YouTube when minimized: hidden video must never keep playing. */}
      {!collapsed && <iframe key={src} src={src} title={station ? `${station.name} by ${station.source}` : `${source} reading radio`} allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />}
      <div hidden={collapsed}>
        <button className="reading-radio-now-playing" onClick={onOpen} aria-label="Open Reading Radio">
          <span aria-hidden="true"><i /><i /><i /></span>
          <b><strong>{station?.name ?? "Reading Radio"}</strong><small>{station?.source ?? source}</small></b>
        </button>
        <button ref={collapseButton} className="reading-radio-size" onClick={() => resizePlayer(true)} aria-expanded="true" aria-label={`Minimize ${source} player`} title="Minimize and stop YouTube"><ArrowsInSimpleIcon size={16} aria-hidden="true" /></button>
        <button className="reading-radio-stop" onClick={() => setSuspended(true)} aria-label="Stop Reading Radio">×</button>
      </div>
      {!collapsed && actionMessage && <p className="reading-radio-action-message" role="status">{actionMessage}</p>}
      {collapsed && <button ref={expandButton} className="reading-radio-bubble" onClick={() => resizePlayer(false)} aria-expanded="false" aria-label={`Expand ${source} player`} title="YouTube stopped — reopen video">
        <PauseIcon size={23} aria-hidden="true" />
        <span><ArrowsOutSimpleIcon size={12} aria-hidden="true" /></span>
      </button>}
    </aside>}
    {open && <aside className={`reading-radio ${showSpotifyDock ? "reading-radio-with-spotify" : ""}`} aria-label="Reading Radio">
    <header><div><small>RADIO</small><strong>Reading Radio</strong></div><button onClick={onClose}>Done</button></header>
    {!online ? <div className="reading-radio-offline"><i aria-hidden="true">⌁</i><strong>You’re offline</strong><p>Reading Radio streams music and will return when your connection does.</p></div> : <>
      <div className="reading-radio-providers" role="group" aria-label="Music service">{(["spotify", "youtube"] as const).map((item) => <button key={item} aria-pressed={provider === item} onClick={() => selectProvider(item)}>{item === "spotify" ? "Spotify" : "YouTube"}</button>)}</div>
      {provider === "spotify" ? <SpotifyAccountPanel spotify={spotify} onPlay={playSpotify} /> : <>
      {target && suspended ? <div className="reading-radio-suspended"><span><strong>{station?.name ?? "Reading Radio"}</strong><small>Playback is paused.</small></span><button onClick={resume}>Resume</button></div> : target ? <div className="reading-radio-current"><span><small>{collapsed ? "STOPPED WHILE MINIMIZED" : "NOW PLAYING"}</small><strong>{station?.name ?? "Your selection"}</strong><em>{station ? `${station.source} · ${station.mood}` : source}</em></span><a href={watchUrl(target)} onClick={(event) => { event.preventDefault(); void openExternal(watchUrl(target)); }} target="_blank" rel="noreferrer">Open in {source} ↗</a></div> : <div className="reading-radio-invitation"><strong>Give the room a pulse.</strong><p>Choose a station. Playback starts only after you make a selection.</p></div>}
      <section><small>STATIONS</small><div className="reading-radio-stations">{STATIONS.map((item) => <button key={item.key} className={station?.key === item.key ? "selected" : ""} onClick={() => choose(item)}><span><strong>{item.name}</strong><small>{item.mood}</small></span><i aria-hidden="true">{station?.key === item.key ? "●" : "○"}</i></button>)}</div></section>
      <form onSubmit={submit}><label htmlFor="reading-radio-url">PLAY SOMETHING ELSE</label><div><input id="reading-radio-url" value={customUrl} onChange={(event) => setCustomUrl(event.target.value)} placeholder="Paste a YouTube video or playlist link" /><button type="submit">Play</button></div>{inputError && <p role="alert">{inputError}</p>}</form>
      {actionMessage && <p className="reading-radio-action-message" role="status">{actionMessage}</p>}
      </>}
      {audioNotice && <p className="reading-radio-action-message" role="status">{audioNotice}</p>}
      <footer>Streaming requires an internet connection. {provider === "spotify" ? "Minimize Spotify to keep listening while you read." : "Minimizing YouTube stops playback; expanding reloads the video."}</footer>
    </>}
  </aside>}
  </>;
}
