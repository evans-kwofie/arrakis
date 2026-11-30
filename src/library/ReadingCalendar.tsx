import { useEffect, useMemo, useRef, useState } from "react";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/icons/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/icons/CaretRight";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/icons/BookOpenText";
import { CheckIcon } from "@phosphor-icons/react/dist/icons/Check";
import { PlusIcon } from "@phosphor-icons/react/dist/icons/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/icons/Trash";
import { dateKey, listReadingActivity, ReadingActivity } from "../data/readingActivity";
import { createReadingPlan, deleteReadingPlan, listReadingPlans, toggleReadingPlan } from "../data/readingPlans";
import { BookRecord } from "../types/book";
import { Button } from "../ui/Button";
import "./ReadingCalendar.css";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

function allActivity(books: BookRecord[]) {
  const recorded = listReadingActivity();
  const represented = new Set(recorded.map((entry) => `${entry.bookId}:${entry.date}`));
  const legacy = books.flatMap((book) => {
    if (!book.lastReadAt) return [];
    const date = dateKey(book.lastReadAt);
    if (represented.has(`${book.id}:${date}`)) return [];
    return [{ bookId: book.id, date, sessions: 1, moves: 1, firstAt: book.lastReadAt, lastAt: book.lastReadAt, startProgress: book.progress, endProgress: book.progress }];
  });
  return [...recorded, ...legacy];
}

function streakLength(days: Set<string>) {
  if (!days.size) return 0;
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if (!days.has(dateKey(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (days.has(dateKey(cursor.getTime()))) { count += 1; cursor.setDate(cursor.getDate() - 1); }
  return count;
}

export function ReadingCalendar({ books }: { books: BookRecord[] }) {
  const [plansRevision, setPlansRevision] = useState(0);
  const plans = useMemo(() => listReadingPlans(), [plansRevision]);
  const activity = useMemo(() => allActivity(books), [books]);
  const byDay = useMemo(() => {
    const grouped = new Map<string, ReadingActivity[]>();
    for (const entry of activity) grouped.set(entry.date, [...(grouped.get(entry.date) ?? []), entry]);
    return grouped;
  }, [activity]);
  const sortedDates = [...byDay.keys()].sort();
  const newest = sortedDates[sortedDates.length - 1];
  const startingDate = newest ? new Date(`${newest}T12:00:00`) : new Date();
  const [month, setMonth] = useState(() => new Date(startingDate.getFullYear(), startingDate.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(newest ?? dateKey(Date.now()));
  const [planning, setPlanning] = useState(false);
  const booksById = useMemo(() => new Map(books.map((book) => [book.id, book])), [books]);
  const key = monthKey(month);
  const monthDays = [...byDay.entries()].filter(([date]) => date.startsWith(key));
  const sessions = monthDays.reduce((total, [, entries]) => total + entries.reduce((sum, entry) => sum + entry.sessions, 0), 0);
  const monthBookIds = new Set(monthDays.flatMap(([, entries]) => entries.map((entry) => entry.bookId)));
  const firstOffset = (month.getDay() + 6) % 7;
  const dayCount = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const slots = Array.from({ length: Math.ceil((firstOffset + dayCount) / 7) * 7 }, (_, index) => {
    const day = index - firstOffset + 1;
    if (day < 1 || day > dayCount) return undefined;
    const date = dateKey(new Date(month.getFullYear(), month.getMonth(), day, 12).getTime());
    const entries = byDay.get(date) ?? [];
    return { date, entries, plans: plans.filter((plan) => plan.date === date), sessions: entries.reduce((sum, entry) => sum + entry.sessions, 0), moves: entries.reduce((sum, entry) => sum + entry.moves, 0) };
  });
  const selectedEntries = byDay.get(selectedDate) ?? [];
  const selectedPlans = plans.filter((plan) => plan.date === selectedDate).sort((a, b) => a.time.localeCompare(b.time));
  const today = dateKey(Date.now());

  function moveMonth(amount: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + amount, 1);
    setMonth(next);
    const dates = [...byDay.keys()].filter((date) => date.startsWith(monthKey(next))).sort();
    setSelectedDate(dates[dates.length - 1] ?? dateKey(new Date(next.getFullYear(), next.getMonth(), 1, 12).getTime()));
  }

  return <section className="reading-calendar-page">
    <div className="calendar-summary"><div><strong>{monthDays.length}</strong><span>days read</span></div><i /><div><strong>{streakLength(new Set(byDay.keys()))}</strong><span>day streak</span></div><i /><div><strong>{sessions}</strong><span>{sessions === 1 ? "session" : "sessions"}</span></div><i /><div><strong>{monthBookIds.size}</strong><span>{monthBookIds.size === 1 ? "book" : "books"}</span></div><p>A quiet record of the days you returned to a book.</p></div>
    <div className="calendar-layout">
      <div className="calendar-board">
        <header><button onClick={() => moveMonth(-1)} aria-label="Previous month"><CaretLeftIcon /></button><h2>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2><button onClick={() => moveMonth(1)} aria-label="Next month"><CaretRightIcon /></button></header>
        <div className="calendar-weekdays">{WEEKDAYS.map((day) => <span key={day}>{day}</span>)}</div>
        <div className="calendar-grid">{slots.map((day, index) => day ? <button key={day.date} className={`${day.entries.length ? "has-reading" : ""} ${day.plans.length ? "has-plan" : ""} ${day.date === selectedDate ? "selected" : ""} ${day.date === today ? "today" : ""}`} onClick={() => { setSelectedDate(day.date); setPlanning(false); }} style={{ "--day-strength": Math.min(1, .18 + day.moves / 12) } as React.CSSProperties}>
          <time>{Number(day.date.slice(-2))}</time>
          {day.plans.length > 0 ? <div className="calendar-day-events">{day.plans.slice(0, 2).map((plan) => { const book = booksById.get(plan.bookId); return <span className={plan.completed ? "completed" : ""} key={plan.id} style={{ "--event-color": book?.accent ?? "#777972" } as React.CSSProperties}><i /><time>{compactPlanTime(plan.time)}</time><b>{book?.title ?? "Removed book"}</b></span>; })}{day.plans.length > 2 && <em>+{day.plans.length - 2} more</em>}</div> : day.entries.length > 0 ? <div className="calendar-day-books">{day.entries.slice(0, 3).map((entry) => <i key={`read-${entry.bookId}`} style={{ background: booksById.get(entry.bookId)?.accent ?? "#777972" }} />)}</div> : <span />}
          <small>{day.sessions ? `${day.sessions} read` : ""}</small>
        </button> : <span className="calendar-blank" key={`blank-${index}`} />)}</div>
      </div>
      <aside className="calendar-day-detail"><header><div><small>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "long" }).toUpperCase()}</small><strong>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric" })}</strong></div><Button variant="secondary" size="small" onClick={() => setPlanning((open) => !open)} disabled={!books.length}><PlusIcon size={12} /> Plan reading</Button></header>{planning && <PlanForm books={books} date={selectedDate} onCancel={() => setPlanning(false)} onCreate={(bookId, time, duration) => { createReadingPlan({ bookId, date: selectedDate, time, duration }); setPlansRevision((value) => value + 1); setPlanning(false); }} />}{selectedPlans.length > 0 && <section className="calendar-plans"><small>PLANNED</small>{selectedPlans.map((plan) => { const book = booksById.get(plan.bookId); return <article className={plan.completed ? "completed" : ""} key={plan.id}><button className="plan-check" onClick={() => { toggleReadingPlan(plan.id); setPlansRevision((value) => value + 1); }} aria-label={plan.completed ? "Mark planned reading incomplete" : "Mark planned reading complete"}>{plan.completed && <CheckIcon size={10} weight="bold" />}</button><time>{formatPlanTime(plan.time)}</time><div><strong>{book?.title ?? "Removed book"}</strong><span>{plan.duration} minutes</span></div><button className="plan-remove" onClick={() => { deleteReadingPlan(plan.id); setPlansRevision((value) => value + 1); }} aria-label="Remove planned reading"><TrashIcon size={12} /></button></article>; })}</section>}{selectedEntries.length > 0 && <section className="calendar-history"><small>READ</small><div className="calendar-day-list">{selectedEntries.map((entry) => { const book = booksById.get(entry.bookId); return <article key={entry.bookId} style={{ "--book-color": book?.accent ?? "#777972" } as React.CSSProperties}><i /><div><strong>{book?.title ?? "Removed book"}</strong><span>{entry.sessions} {entry.sessions === 1 ? "session" : "sessions"}{entry.endProgress > 0 && ` · ${Math.round(entry.endProgress * 100)}%`}</span><small>{new Date(entry.lastAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small></div></article>; })}</div></section>}{!planning && !selectedPlans.length && !selectedEntries.length && <div className="calendar-quiet"><BookOpenTextIcon size={28} weight="light" /><strong>Nothing planned yet</strong><p>Set aside time for the books you want to return to.</p></div>}</aside>
    </div>
  </section>;
}

function formatPlanTime(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function compactPlanTime(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], { hour: "numeric", minute: minute ? "2-digit" : undefined }).replace(" ", "").toLowerCase();
}

function PlanForm({ books, date, onCancel, onCreate }: { books: BookRecord[]; date: string; onCancel: () => void; onCreate: (bookId: string, time: string, duration: number) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [bookId, setBookId] = useState(books[0]?.id ?? "");
  const [time, setTime] = useState("19:00");
  const [duration, setDuration] = useState(30);
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!formRef.current?.contains(target) && !target?.closest(".calendar-day-detail>header>button")) onCancel();
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onCancel(); };
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("pointerdown", onPointerDown); window.removeEventListener("keydown", onKeyDown); };
  }, [onCancel]);
  return <form ref={formRef} className="reading-plan-form" role="dialog" aria-label={`Plan reading for ${date}`} onSubmit={(event) => { event.preventDefault(); if (bookId) onCreate(bookId, time, duration); }}><small>NEW READING BLOCK</small><label><span>Book</span><select autoFocus value={bookId} onChange={(event) => setBookId(event.target.value)}>{books.map((book) => <option key={book.id} value={book.id}>{book.title}</option>)}</select></label><div><label><span>Time</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label><label><span>For</span><select value={duration} onChange={(event) => setDuration(Number(event.target.value))}>{[15, 30, 45, 60, 90].map((minutes) => <option key={minutes} value={minutes}>{minutes} min</option>)}</select></label></div><footer><Button variant="ghost" size="small" onClick={onCancel}>Cancel</Button><Button variant="primary" size="small" type="submit">Add to {new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</Button></footer></form>;
}
