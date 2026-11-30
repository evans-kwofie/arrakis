export type PageTurnSoundLevel = "off" | "soft" | "full";
export type PageTurnDirection = "next" | "previous";

const PAGE_TURN_URL = "/audio/page-turn/recorded-page-turn.wav";

function volumeFor(level: PageTurnSoundLevel) {
  return level === "full" ? .72 : level === "soft" ? .38 : 0;
}

export class PageTurnSoundPlayer {
  private readonly fallback = new Audio(PAGE_TURN_URL);
  private context?: AudioContext;
  private buffer?: AudioBuffer;
  private disposed = false;

  constructor() {
    this.fallback.preload = "auto";
    this.fallback.load();
    void this.prepare();
  }

  private async prepare() {
    try {
      const response = await fetch(PAGE_TURN_URL);
      if (!response.ok) throw new Error(`Page-turn audio returned ${response.status}`);
      const encoded = await response.arrayBuffer();
      if (this.disposed) return;
      const context = new AudioContext({ latencyHint: "interactive" });
      this.context = context;
      this.buffer = await context.decodeAudioData(encoded);
    } catch (cause) {
      console.warn("Could not prepare page-turn sound", cause);
    }
  }

  play(direction: PageTurnDirection, level: PageTurnSoundLevel) {
    const volume = volumeFor(level);
    if (!volume || this.disposed) return;

    const context = this.context;
    const buffer = this.buffer;
    if (!context || !buffer) return this.playFallback(direction, volume);

    const start = () => {
      if (this.disposed || context.state === "closed") return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = direction === "next" ? 1 : .94;
      gain.gain.value = volume;
      source.connect(gain).connect(context.destination);
      source.start();
    };

    if (context.state === "suspended") {
      void context.resume().then(start).catch(() => this.playFallback(direction, volume));
    } else {
      start();
    }
  }

  private playFallback(direction: PageTurnDirection, volume: number) {
    this.fallback.pause();
    this.fallback.currentTime = 0;
    this.fallback.volume = volume;
    this.fallback.playbackRate = direction === "next" ? 1 : .94;
    void this.fallback.play().catch((cause) => console.warn("Could not play page-turn sound", cause));
  }

  dispose() {
    this.disposed = true;
    this.fallback.pause();
    if (this.context && this.context.state !== "closed") void this.context.close();
  }
}
