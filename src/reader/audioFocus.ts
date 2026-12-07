export type AudioActivity = { supported: boolean; active: boolean };

// Two consecutive checks avoid pausing for a brief notification sound. The
// monitor never resumes audio: restarting always requires the reader's action.
export function watchExternalAudio(
  check: () => Promise<AudioActivity>,
  interrupt: () => void,
  schedule: (callback: () => void) => () => void = callback => {
    const timer = setTimeout(callback, 500);
    return () => clearTimeout(timer);
  },
) {
  let stopped = false;
  let activeChecks = 0;
  let cancelTimer: (() => void) | undefined;
  async function poll() {
    try {
      const activity = await check();
      if (stopped) return;
      if (!activity.supported) { stopped = true; return; }
      activeChecks = activity.active ? activeChecks + 1 : 0;
      if (activeChecks >= 2) { stopped = true; interrupt(); return; }
    } catch { activeChecks = 0; }
    if (!stopped) cancelTimer = schedule(() => void poll());
  }
  void poll();
  return () => { stopped = true; cancelTimer?.(); };
}
