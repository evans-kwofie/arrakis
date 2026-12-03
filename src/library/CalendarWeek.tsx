import { ReadingActivity } from "../data/readingActivity";
import { ReadingPlan } from "../data/readingPlans";
import { isUnplannedActivity, readingPlanState } from "../data/readingSchedule";
import { BookRecord } from "../types/book";
import { CALENDAR_END_HOUR, CALENDAR_START_HOUR, calendarColor, formatTime, HOUR_HEIGHT, keyFor, timeFromMinutes, timeMinutes, weekDates } from "./calendarUtils";

export function CalendarWeek({ anchor, books, plans, activity, onCreate, onSelect }: { anchor: Date; books: BookRecord[]; plans: ReadingPlan[]; activity: ReadingActivity[]; onCreate: (date: string, time: string) => void; onSelect: (plan: ReadingPlan) => void }) {
  const days = weekDates(anchor);
  const booksById = new Map(books.map((book) => [book.id, book]));
  const hours = Array.from({ length: CALENDAR_END_HOUR - CALENDAR_START_HOUR }, (_, index) => CALENDAR_START_HOUR + index);
  const today = keyFor(new Date());
  const now = new Date();
  const nowTop = (now.getHours() * 60 + now.getMinutes() - CALENDAR_START_HOUR * 60) / 60 * HOUR_HEIGHT;
  const gridHeight = (CALENDAR_END_HOUR - CALENDAR_START_HOUR) * HOUR_HEIGHT;

  return <div className="calendar-week-shell">
    <div className="week-header"><span />{days.map((day) => <div className={keyFor(day) === today ? "today" : ""} key={keyFor(day)}><small>{day.toLocaleDateString(undefined, { weekday: "short" })}</small><strong>{day.getDate()}</strong></div>)}</div>
    <div className="week-scroll">
      <div className="week-time-axis" style={{ height: gridHeight }}>{hours.map((hour) => <time className={hour === CALENDAR_START_HOUR ? "week-time-start" : ""} key={hour} style={{ top: hour === CALENDAR_START_HOUR ? 7 : (hour - CALENDAR_START_HOUR) * HOUR_HEIGHT }}>{formatTime(`${String(hour).padStart(2, "0")}:00`)}</time>)}</div>
      <div className="week-columns" style={{ height: gridHeight }}>{days.map((day) => {
        const date = keyFor(day);
        const dayPlans = plans.filter((plan) => plan.date === date);
        const unplanned = activity.filter((entry) => entry.date === date && isUnplannedActivity(entry, plans));
        return <div className={`week-day-column ${date === today ? "today" : ""}`} key={date} onDoubleClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const minutes = CALENDAR_START_HOUR * 60 + (event.clientY - rect.top) / HOUR_HEIGHT * 60;
          onCreate(date, timeFromMinutes(minutes));
        }}>
          {hours.slice(1).map((hour) => <i className="week-hour-line" style={{ top: (hour - CALENDAR_START_HOUR) * HOUR_HEIGHT }} key={hour} />)}
          {dayPlans.map((plan) => { const book = booksById.get(plan.bookId); const top = Math.max(0, (timeMinutes(plan.time) - CALENDAR_START_HOUR * 60) / 60 * HOUR_HEIGHT); const height = Math.max(42, plan.duration / 60 * HOUR_HEIGHT); const state = readingPlanState(plan, activity); return <button className={`week-event state-${state} ${height < 62 ? "compact" : ""}`} key={plan.id} style={{ top, height, "--event-color": calendarColor(book?.id ?? plan.bookId) } as React.CSSProperties} onClick={() => onSelect(plan)}>
            <small>{formatTime(plan.time)}</small><strong>{book?.title ?? "Removed book"}</strong><span>{book?.author}</span><em>{state === "completed" ? "Read" : state}</em>
          </button>; })}
          {unplanned.map((entry) => { const book = booksById.get(entry.bookId); const dateTime = new Date(entry.firstAt); const top = Math.max(0, (dateTime.getHours() * 60 + dateTime.getMinutes() - CALENDAR_START_HOUR * 60) / 60 * HOUR_HEIGHT); const height = Math.max(42, Math.min(90, (entry.lastAt - entry.firstAt) / 60_000) / 60 * HOUR_HEIGHT); return <div className={`week-event unplanned ${height < 62 ? "compact" : ""}`} key={`actual-${entry.bookId}-${entry.date}`} style={{ top, height, "--event-color": calendarColor(book?.id ?? entry.bookId) } as React.CSSProperties}><small>{dateTime.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small><strong>{book?.title ?? "Removed book"}</strong><span>{book?.author ?? "Unknown author"}</span><em>Unplanned</em></div>; })}
          {date === today && nowTop >= 0 && nowTop <= gridHeight && <div className="calendar-now-line" style={{ top: nowTop }}><b /></div>}
        </div>;
      })}</div>
    </div>
    <p className="week-hint">Double-click an open time to plan a reading session.</p>
  </div>;
}
