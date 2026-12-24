type SwipeDirection = "left" | "right";
type SwipeOptions = {
  enabled: () => boolean;
  canStart?: (target: Element) => boolean;
  onSwipe: (direction: SwipeDirection) => void;
};

/** Single-finger page turns; leave vertical drags, selections and pinches alone. */
export function attachPageSwipe(surface: HTMLElement | Document, options: SwipeOptions) {
  const doc = surface.ownerDocument ?? (surface as Document);
  let gesture: { x: number; y: number; time: number; horizontal: boolean } | undefined;
  let suppressClickUntil = 0;
  const available = () => options.enabled()
    && (doc.defaultView?.visualViewport?.scale ?? 1) <= 1
    && !doc.getSelection()?.toString();
  const start = (event: TouchEvent) => {
    gesture = undefined;
    const target = event.target as Element | null;
    if (event.touches.length !== 1 || !available() || !target?.closest
      || target.closest("input, textarea, select, a, [contenteditable=true]")
      || (options.canStart && !options.canStart(target))) return;
    const touch = event.touches[0];
    gesture = { x: touch.clientX, y: touch.clientY, time: event.timeStamp, horizontal: false };
  };
  const move = (event: TouchEvent) => {
    if (!gesture) return;
    if (event.touches.length !== 1 || !available() || event.timeStamp - gesture.time > 700) {
      gesture = undefined;
      return;
    }
    const touch = event.touches[0];
    const dx = Math.abs(touch.clientX - gesture.x);
    const dy = Math.abs(touch.clientY - gesture.y);
    if (!gesture.horizontal && Math.max(dx, dy) >= 12) {
      if (dx <= dy * 1.5) { gesture = undefined; return; }
      gesture.horizontal = true;
    }
    if (gesture.horizontal) {
      // A drag must never also activate the margin button or an image below it.
      suppressClickUntil = Date.now() + 500;
      event.preventDefault();
    }
  };
  const end = (event: TouchEvent) => {
    const completed = gesture;
    gesture = undefined;
    if (!completed?.horizontal || event.touches.length || !available()) return;
    suppressClickUntil = Date.now() + 500;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - completed.x;
    const dy = touch.clientY - completed.y;
    if (event.timeStamp - completed.time > 700 || Math.abs(dx) < 60 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
    event.preventDefault();
    options.onSwipe(dx < 0 ? "left" : "right");
  };
  const cancel = () => { gesture = undefined; };
  const click = (event: MouseEvent) => {
    const target = event.target as Element | null;
    if (event.detail && Date.now() < suppressClickUntil
      && (!options.canStart || (target?.closest && options.canStart(target)))) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  // DOM's union overloads do not share the typed event maps for these targets.
  const target: EventTarget = surface;
  target.addEventListener("touchstart", start as EventListener, { passive: true });
  target.addEventListener("touchmove", move as EventListener, { passive: false });
  target.addEventListener("touchend", end as EventListener, { passive: false });
  target.addEventListener("touchcancel", cancel);
  target.addEventListener("click", click as EventListener, true);
  return () => {
    target.removeEventListener("touchstart", start as EventListener);
    target.removeEventListener("touchmove", move as EventListener);
    target.removeEventListener("touchend", end as EventListener);
    target.removeEventListener("touchcancel", cancel);
    target.removeEventListener("click", click as EventListener, true);
  };
}
