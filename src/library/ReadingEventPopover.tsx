import { useEffect, useRef } from "react";
import { ReadingActivity } from "../data/readingActivity";
import { ReadingPlan, ReadingPlanStatus } from "../data/readingPlans";
import { readingPlanState } from "../data/readingSchedule";
import { BookRecord } from "../types/book";
import { useObjectUrl } from "./useObjectUrl";
import { dateFromKey, formatTimeRange } from "./calendarUtils";

export function ReadingEventPopover({ plan, book, activity, onClose, onOpen, onEdit, onStatus, onDelete }: { plan: ReadingPlan; book?: BookRecord; activity: ReadingActivity[]; onClose: () => void; onOpen: () => void; onEdit: () => void; onStatus: (status: ReadingPlanStatus) => void; onDelete: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const cover = useObjectUrl(book?.cover, book?.coverType);
  const state = readingPlanState(plan, activity);
  useEffect(() => {
    const close = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) onClose(); };
    window.setTimeout(() => document.addEventListener("pointerdown", close));
    return () => document.removeEventListener("pointerdown", close);
  }, [onClose]);
  return <aside ref={ref} className="reading-event-popover">
    <header>{cover ? <img src={cover} alt="" /> : <i style={{ background: book?.accent }} />}<div><small>{state.toUpperCase()}</small><strong>{book?.title ?? "Removed book"}</strong><span>{book?.author}</span></div><button onClick={onClose}>×</button></header>
    <dl><div><dt>When</dt><dd>{dateFromKey(plan.date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</dd></div><div><dt>Time</dt><dd>{formatTimeRange(plan.time, plan.duration)}</dd></div><div><dt>Reminder</dt><dd>{plan.reminderMinutes == null ? "Use calendar default" : plan.reminderMinutes ? `${plan.reminderMinutes} minutes before` : "At start time"}</dd></div></dl>
    <button className="event-open-book" onClick={onOpen}>Open book at {Math.round((book?.progress ?? 0) * 100)}%</button>
    <footer><button onClick={onEdit}>Edit</button>{state !== "completed" && <button onClick={() => onStatus("completed")}>Mark read</button>}{state === "completed" && <button onClick={() => onStatus("planned")}>Mark unread</button>}<button onClick={() => onStatus("skipped")}>Skip</button><button className="danger" onClick={onDelete}>Delete</button></footer>
  </aside>;
}
