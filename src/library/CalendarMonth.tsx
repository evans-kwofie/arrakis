import { ReadingActivity, dateKey } from "../data/readingActivity";
import { ReadingPlan } from "../data/readingPlans";
import { isUnplannedActivity, readingPlanState } from "../data/readingSchedule";
import { BookRecord } from "../types/book";
import { calendarColor, formatTime, keyFor, WEEKDAYS } from "./calendarUtils";

export function CalendarMonth({ month, books, plans, activity, selectedDate, onDate, onSelect }: { month: Date; books: BookRecord[]; plans: ReadingPlan[]; activity: ReadingActivity[]; selectedDate: string; onDate: (date: string) => void; onSelect: (plan: ReadingPlan) => void }) {
  const booksById = new Map(books.map((book) => [book.id, book]));
  const firstOffset = (month.getDay() + 6) % 7;
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = dateKey(Date.now());
  const slots = Array.from({ length: Math.ceil((firstOffset + dayCount) / 7) * 7 }, (_, index) => {
    const day = index - firstOffset + 1;
    if (day < 1 || day > dayCount) return;
    const date = keyFor(new Date(month.getFullYear(), month.getMonth(), day, 12));
    return { date, plans: plans.filter((plan) => plan.date === date), activity: activity.filter((entry) => entry.date === date) };
  });

  return <div className="calendar-month-board">
    <div className="calendar-weekdays">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}</div>
    <div className="calendar-month-grid">{slots.map((slot, index) => {
      if (!slot) return <span className="calendar-blank" key={`blank-${index}`} />;
      const unplanned = slot.activity.filter((entry) => isUnplannedActivity(entry, plans));
      const events = [
        ...slot.plans.map((plan) => ({ kind: "plan" as const, sortAt: new Date(`${plan.date}T${plan.time}:00`).getTime(), plan })),
        ...unplanned.map((entry) => ({ kind: "unplanned" as const, sortAt: entry.firstAt, entry })),
      ].sort((left, right) => left.sortAt - right.sortAt);
      return <div className={`calendar-month-day ${slot.date === today ? "today" : ""} ${slot.date === selectedDate ? "selected" : ""}`} key={slot.date} onClick={() => onDate(slot.date)}>
        <time dateTime={slot.date}>{Number(slot.date.slice(-2))}</time>
        <div>{events.slice(0, 3).map((event) => {
          if (event.kind === "plan") {
            const { plan } = event;
            const book = booksById.get(plan.bookId);
            const state = readingPlanState(plan, activity);
            return <button key={plan.id} className={`month-event state-${state}`} style={{ "--event-color": calendarColor(book?.id ?? plan.bookId) } as React.CSSProperties} onClick={(pointerEvent) => { pointerEvent.stopPropagation(); onSelect(plan); }}>
              <i /><span><small>{formatTime(plan.time)}</small><strong>{book?.title ?? "Removed book"}</strong><em>{book?.author}</em></span>
              <b className="month-event-preview"><strong>{book?.title}</strong><span>{book?.author}</span><small>{plan.duration} minutes · {state}</small></b>
            </button>;
          }
          const { entry } = event;
          const book = booksById.get(entry.bookId);
          const started = new Date(entry.firstAt);
          return <div key={`actual-${entry.bookId}-${entry.date}`} className="month-event unplanned" style={{ "--event-color": calendarColor(book?.id ?? entry.bookId) } as React.CSSProperties}>
            <i /><span><small>{started.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small><strong>{book?.title ?? "Removed book"}</strong><em>{book?.author}</em></span>
            <b className="month-event-preview"><strong>{book?.title}</strong><span>{book?.author ?? "Unknown author"}</span><small>Unplanned reading</small></b>
          </div>;
        })}{events.length > 3 && <small className="month-more">+{events.length - 3} more</small>}</div>
        {slot.activity.length > 0 && <small className="month-read-mark">{slot.activity.length} read</small>}
      </div>;
    })}</div>
  </div>;
}
