import { RefObject, useEffect, useRef, useState } from "react";
import { FoliateViewElement } from "../types/book";

export type NarrationStatus = "idle" | "playing" | "paused";

type SpokenFragment = { text: string; marks: Array<{ index: number; name: string }>; language?: string };

const VOICE_KEY = "arrakis-narration-voice";
const RATE_KEY = "arrakis-narration-rate";

function parseSSML(source: string): SpokenFragment {
  const doc = new DOMParser().parseFromString(source, "application/xml");
  const marks: SpokenFragment["marks"] = [];
  let text = "";
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent ?? "";
      return;
    }
    if (node instanceof Element && node.localName === "mark") {
      marks.push({ index: text.length, name: node.getAttribute("name") ?? "" });
      return;
    }
    if (node instanceof Element && node.localName === "break") text += " ";
    node.childNodes.forEach(visit);
  };
  visit(doc.documentElement);
  return { text, marks, language: doc.documentElement.getAttribute("xml:lang") ?? undefined };
}

function storedRate() {
  const value = Number(localStorage.getItem(RATE_KEY));
  return Number.isFinite(value) && value >= .7 && value <= 1.6 ? value : 1;
}

export function useSystemNarration(view: RefObject<FoliateViewElement | undefined>, language?: string) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURIState] = useState(() => localStorage.getItem(VOICE_KEY) ?? "");
  const [rate, setRateState] = useState(storedRate);
  const [status, setStatusState] = useState<NarrationStatus>("idle");
  const [error, setError] = useState<string>();
  const statusRef = useRef<NarrationStatus>("idle");
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const voiceURIRef = useRef(voiceURI);
  const rateRef = useRef(rate);
  const pendingSection = useRef(false);
  const restartOnResume = useRef(false);
  const continuationTimer = useRef<number | undefined>(undefined);

  const setStatus = (value: NarrationStatus) => {
    statusRef.current = value;
    setStatusState(value);
  };

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices().sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name));
      voicesRef.current = available;
      setVoices(available);
      setVoiceURIState((current) => {
        if (available.some((voice) => voice.voiceURI === current)) return current;
        const locale = language?.toLocaleLowerCase();
        const preferred = available.find((voice) => voice.localService && locale && voice.lang.toLocaleLowerCase().startsWith(locale))
          ?? available.find((voice) => voice.localService && voice.lang.toLocaleLowerCase().startsWith("en"))
          ?? available.find((voice) => voice.default)
          ?? available[0];
        return preferred?.voiceURI ?? "";
      });
    };
    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
  }, [language, supported]);

  useEffect(() => { voiceURIRef.current = voiceURI; }, [voiceURI]);
  useEffect(() => { rateRef.current = rate; }, [rate]);

  useEffect(() => () => {
    window.clearTimeout(continuationTimer.current);
    pendingSection.current = false;
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);

  function stop() {
    window.clearTimeout(continuationTimer.current);
    pendingSection.current = false;
    restartOnResume.current = false;
    if (supported) window.speechSynthesis.cancel();
    setStatus("idle");
  }

  function speak(source?: string): void {
    if (!source || !supported || statusRef.current !== "playing") return stop();
    const fragment = parseSSML(source);
    if (!fragment.text.trim()) { void speakNext(); return; }
    const utterance = new SpeechSynthesisUtterance(fragment.text);
    utterance.rate = rateRef.current;
    utterance.lang = fragment.language || language || "en";
    utterance.voice = voicesRef.current.find((voice) => voice.voiceURI === voiceURIRef.current) ?? null;
    utterance.onboundary = (event) => {
      const mark = [...fragment.marks].reverse().find((item) => item.index <= event.charIndex);
      if (mark?.name) view.current?.tts?.setMark(mark.name);
    };
    utterance.onend = () => { if (statusRef.current === "playing") void speakNext(); };
    utterance.onerror = (event) => {
      if (event.error === "canceled" || event.error === "interrupted") return;
      setError("The selected system voice could not continue.");
      stop();
    };
    window.speechSynthesis.speak(utterance);
  }

  async function speakNext(): Promise<void> {
    const element = view.current;
    if (!element || statusRef.current !== "playing") return;
    const next = element.tts?.next();
    if (next) { speak(next); return; }
    pendingSection.current = true;
    try {
      await element.next();
      continuationTimer.current = window.setTimeout(() => {
        if (!pendingSection.current) return;
        pendingSection.current = false;
        setStatus("idle");
      }, 1200);
    } catch {
      pendingSection.current = false;
      setStatus("idle");
    }
  }

  async function start() {
    if (!supported) return setError("System narration is not available on this computer.");
    setError(undefined);
    if (statusRef.current === "paused" && !restartOnResume.current) {
      window.speechSynthesis.resume();
      return setStatus("playing");
    }
    restartOnResume.current = false;
    const element = view.current;
    if (!element) return;
    window.speechSynthesis.cancel();
    await element.initTTS("sentence");
    setStatus("playing");
    const range = element.lastLocation?.range;
    speak(range ? element.tts?.from(range) : element.tts?.start());
  }

  function pause() {
    if (!supported || statusRef.current !== "playing") return;
    window.speechSynthesis.pause();
    setStatus("paused");
  }

  async function continueAfterLoad() {
    if (!pendingSection.current || statusRef.current !== "playing") return;
    window.clearTimeout(continuationTimer.current);
    pendingSection.current = false;
    const element = view.current;
    if (!element) return stop();
    await element.initTTS("sentence");
    speak(element.tts?.start());
  }

  function setVoiceURI(value: string) {
    localStorage.setItem(VOICE_KEY, value);
    voiceURIRef.current = value;
    setVoiceURIState(value);
    applyChangedNarrationSetting();
  }

  function setRate(value: number) {
    localStorage.setItem(RATE_KEY, String(value));
    rateRef.current = value;
    setRateState(value);
    applyChangedNarrationSetting();
  }

  function applyChangedNarrationSetting() {
    if (!supported || statusRef.current === "idle") return;
    window.clearTimeout(continuationTimer.current);
    const wasPaused = statusRef.current === "paused";
    if (!wasPaused) setStatus("idle");
    window.speechSynthesis.cancel();
    pendingSection.current = false;
    if (wasPaused) {
      restartOnResume.current = true;
      return;
    }
    window.setTimeout(() => void start(), 0);
  }

  return { supported, voices, voiceURI, setVoiceURI, rate, setRate, status, error, start, pause, stop, continueAfterLoad };
}
