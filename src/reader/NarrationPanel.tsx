import { PauseIcon } from "@phosphor-icons/react/dist/icons/Pause";
import { PlayIcon } from "@phosphor-icons/react/dist/icons/Play";
import { SpeakerHighIcon } from "@phosphor-icons/react/dist/icons/SpeakerHigh";
import { StopIcon } from "@phosphor-icons/react/dist/icons/Stop";
import { NarrationStatus } from "./useSystemNarration";
import { Select } from "../ui/Select";
import "./NarrationPanel.css";

type Props = {
  open: boolean;
  supported: boolean;
  voices: SpeechSynthesisVoice[];
  voiceURI: string;
  rate: number;
  status: NarrationStatus;
  error?: string;
  onVoice: (voiceURI: string) => void;
  onRate: (rate: number) => void;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onClose: () => void;
};

const RATES = [.85, 1, 1.15, 1.35];

export function NarrationPanel({ open, supported, voices, voiceURI, rate, status, error, onVoice, onRate, onPlay, onPause, onStop, onClose }: Props) {
  return <aside className={`reader-panel narration-panel ${open ? "open" : ""}`}>
    <header><div><small>LISTEN</small><strong>System narration</strong></div><button onClick={onClose}>Done</button></header>
    <div className={`narration-now ${status === "playing" ? "speaking" : ""}`}>
      <span className="narration-symbol"><SpeakerHighIcon size={21} weight="light" /></span>
      <div><small>{status === "playing" ? "READING ALOUD" : status === "paused" ? "PAUSED" : "READY"}</small><strong>{status === "playing" ? "Following the passage" : "Listen from this page"}</strong></div>
      <span className="narration-bars" aria-hidden="true"><i /><i /><i /><i /></span>
    </div>
    {!supported ? <p className="narration-unavailable">This system does not expose a narration voice to Arrakis.</p> : <>
      <section className="narration-controls">
        <button className="narration-play" onClick={status === "playing" ? onPause : onPlay}>{status === "playing" ? <PauseIcon size={16} weight="fill" /> : <PlayIcon size={16} weight="fill" />}<span>{status === "playing" ? "Pause" : status === "paused" ? "Resume" : "Read aloud"}</span></button>
        <button className="narration-stop" onClick={onStop} disabled={status === "idle"} aria-label="Stop narration"><StopIcon size={13} weight="fill" /></button>
      </section>
      <section><small>VOICE</small><Select className="reader-select" ariaLabel="Narration voice" value={voiceURI} options={voices.map((voice) => ({ value: voice.voiceURI, label: `${voice.name} · ${voice.lang}${voice.localService ? " · On device" : ""}` }))} onChange={onVoice} /></section>
      <section><small>PACE</small><div className="narration-rates">{RATES.map((value) => <button key={value} className={rate === value ? "selected" : ""} onClick={() => onRate(value)}>{value === 1 ? "1×" : `${value}×`}</button>)}</div></section>
      <p className="narration-note">Uses voices installed on this computer. Voice and pace changes resume from the current passage. The book’s text remains on your device.</p>
    </>}
    {error && <p className="narration-error" role="alert">{error}</p>}
  </aside>;
}
