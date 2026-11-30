import { FormEvent, useEffect, useMemo, useState } from "react";
import "./ReadingRadio.css";

type YouTubeTarget = { kind: "video" | "playlist"; id: string };
type Station = YouTubeTarget & { key: string; name: string; source: string; mood: string };

const STATIONS: Station[] = [
  { key: "lofi", kind: "video", id: "lTRiuFIWV54", name: "Lo-fi focus", source: "Lofi Girl", mood: "Steady, wordless beats" },
  { key: "jazz", kind: "video", id: "CBSlu_VMS9U", name: "Late café", source: "Lofi Girl", mood: "Soft jazz and warm rhythm" },
  { key: "classical", kind: "video", id: "hXmE90Lk5PQ", name: "Morning classical", source: "Calm Classics", mood: "Peaceful piano and strings" },
];

function parseYouTubeUrl(input: string): YouTubeTarget | undefined {
  const value = input.trim();
  if (/^[\w-]{11}$/.test(value)) return { kind: "video", id: value };
  try {
    const url = new URL(value.startsWith("http") ? value : `https://${value}`);
    const host = url.hostname.replace(/^www\./, "");
    if (!["youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host)) return;
    const playlist = url.searchParams.get("list");
    const path = url.pathname.split("/").filter(Boolean);
    if (playlist) return /^[\w-]+$/.test(playlist) ? { kind: "playlist", id: playlist } : undefined;
    const video = host === "youtu.be" ? path[0] : url.searchParams.get("v") ?? (["embed", "shorts", "live"].includes(path[0]) ? path[1] : undefined);
    return video && /^[\w-]{11}$/.test(video) ? { kind: "video", id: video } : undefined;
  } catch {
    return;
  }
}

function embedUrl(target: YouTubeTarget) {
  const parameters = new URLSearchParams({ autoplay: "1", playsinline: "1", rel: "0" });
  if (target.kind === "playlist") parameters.set("list", target.id);
  if (window.location.origin.startsWith("http")) parameters.set("origin", window.location.origin);
  const path = target.kind === "playlist" ? "videoseries" : target.id;
  return `https://www.youtube.com/embed/${path}?${parameters}`;
}

function watchUrl(target: YouTubeTarget) {
  return target.kind === "playlist" ? `https://www.youtube.com/playlist?list=${encodeURIComponent(target.id)}` : `https://www.youtube.com/watch?v=${encodeURIComponent(target.id)}`;
}

export function ReadingRadio({ open, onClose, onOpen }: { open: boolean; onClose: () => void; onOpen: () => void }) {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [station, setStation] = useState<Station>();
  const [customUrl, setCustomUrl] = useState("");
  const [customTarget, setCustomTarget] = useState<YouTubeTarget>();
  const [inputError, setInputError] = useState("");
  const [suspended, setSuspended] = useState(false);
  const target = customTarget ?? station;
  const src = useMemo(() => target && online && !suspended ? embedUrl(target) : "", [online, suspended, target]);

  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      if (!navigator.onLine) setSuspended(true);
    };
    const visibility = () => { if (document.hidden) setSuspended(true); };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  function choose(next: Station) {
    setStation(next);
    setCustomTarget(undefined);
    setInputError("");
    setSuspended(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseYouTubeUrl(customUrl);
    if (!parsed) return setInputError("Paste a valid YouTube video or playlist link.");
    setCustomTarget(parsed);
    setStation(undefined);
    setInputError("");
    setSuspended(false);
  }

  if (!open && !target) return null;

  return <>
    {target && online && !suspended && <aside className="reading-radio-dock" aria-label="Now playing on Reading Radio">
      <iframe key={src} src={src} title={station ? `${station.name} by ${station.source}` : "YouTube reading radio"} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
      <div>
        <button className="reading-radio-now-playing" onClick={onOpen} aria-label="Open Reading Radio">
          <span aria-hidden="true"><i /><i /><i /></span>
          <b><strong>{station?.name ?? "Reading Radio"}</strong><small>{station?.source ?? "YouTube"}</small></b>
        </button>
        <button className="reading-radio-stop" onClick={() => setSuspended(true)} aria-label="Stop Reading Radio">×</button>
      </div>
    </aside>}
    {open && <aside className="reading-radio" aria-label="Reading Radio">
    <header><div><small>RADIO</small><strong>Reading Radio</strong></div><button onClick={onClose}>Done</button></header>
    {!online ? <div className="reading-radio-offline"><i aria-hidden="true">⌁</i><strong>You’re offline</strong><p>Reading Radio streams from YouTube and will return when your connection does.</p></div> : <>
      {target && suspended ? <div className="reading-radio-suspended"><span><strong>{station?.name ?? "Reading Radio"}</strong><small>Playback is paused.</small></span><button onClick={() => setSuspended(false)}>Resume</button></div> : target ? <div className="reading-radio-current"><span><small>NOW PLAYING</small><strong>{station?.name ?? "Your selection"}</strong><em>{station ? `${station.source} · ${station.mood}` : "YouTube"}</em></span><a href={watchUrl(target)} target="_blank" rel="noreferrer">Open in YouTube ↗</a></div> : <div className="reading-radio-invitation"><strong>Give the room a pulse.</strong><p>Choose a station. Playback starts only after you make a selection.</p></div>}
      <section><small>STATIONS</small><div className="reading-radio-stations">{STATIONS.map((item) => <button key={item.key} className={station?.key === item.key ? "selected" : ""} onClick={() => choose(item)}><span><strong>{item.name}</strong><small>{item.mood}</small></span><i aria-hidden="true">{station?.key === item.key ? "●" : "○"}</i></button>)}</div></section>
      <form onSubmit={submit}><label htmlFor="reading-radio-url">PLAY SOMETHING ELSE</label><div><input id="reading-radio-url" value={customUrl} onChange={(event) => setCustomUrl(event.target.value)} placeholder="Paste a YouTube video or playlist link" /><button type="submit">Play</button></div>{inputError && <p role="alert">{inputError}</p>}</form>
      <footer>Streaming requires an internet connection. Music continues in the compact player when this panel is closed.</footer>
    </>}
  </aside>}
  </>;
}
