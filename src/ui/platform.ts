// The WebView reports the host OS: macOS uses ⌘ (Meta) for shortcuts, Windows and Linux use Ctrl.
export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform);

/** The shortcut modifier key's name as shown to the user: "⌘" on macOS, "Ctrl" elsewhere. */
export const modifierLabel = isMac ? "⌘" : "Ctrl";

/** Whether the platform's shortcut modifier is held. On macOS, Ctrl-click opens the context menu instead. */
export function hasShortcutModifier(event: { metaKey: boolean; ctrlKey: boolean }) {
  return isMac ? event.metaKey : event.ctrlKey;
}
