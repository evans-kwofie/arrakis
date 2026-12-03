import { useEffect, useMemo, useRef, useState } from "react";
import { BellIcon } from "@phosphor-icons/react/dist/icons/Bell";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/icons/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/icons/CaretRight";
import { PlusIcon } from "@phosphor-icons/react/dist/icons/Plus";
import { dateKey, listReadingActivity, ReadingActivity } from "../data/readingActivity";
import { createReadingPlan, deleteReadingPlan, listReadingPlans, ReadingPlan, ReadingPlanInput, setReadingPlanStatus, updateReadingPlan } from "../data/readingPlans";
import { disableReadingReminders, enableReadingReminders, getReminderPreferences, saveReminderPreferences } from "../data/readingReminders";
import { BookRecord } from "../types/book";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { CalendarMonth } from "./CalendarMonth";
import { CalendarWeek } from "./CalendarWeek";
import { addDays, dateFromKey, keyFor, startOfWeek, weekDates } from "./calendarUtils";
import { ReadingEventPopover } from "./ReadingEventPopover";
import { ReadingGoal } from "./ReadingGoal";
import { ReadingPlanForm } from "./ReadingPlanForm";
import "./ReadingCalendar.css";

type CalendarView = "week" | "month";
type DraftPlan = { date: string; time: string; plan?: ReadingPlan };

function allActivity(books: BookRecord[]) {
  const recorded = listReadingActivity();
  const represented = new Set(recorded.map((entry) => `${entry.bookId}:${entry.date}`));
  const legacy: ReadingActivity[] = books.flatMap((book) => {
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
  if (!days.has(keyFor(cursor))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (days.has(keyFor(cursor))) { count += 1; cursor.setDate(cursor.getDate() - 1); }
  return count;
}

export function ReadingCalendar({ books, onOpen }: { books: BookRecord[]; onOpen: (book: BookRecord) => void }) {
  const [revision, setRevision] = useState(0);
  const [view, setView] = useState<CalendarView>("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => dateKey(Date.now()));
  const [draft, setDraft] = useState<DraftPlan>();
  const [selectedPlan, setSelectedPlan] = useState<ReadingPlan>();
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [reminderError, setReminderError] = useState("");
  const [reminders, setReminders] = useState(getReminderPreferences);
  const reminderPopover = useRef<HTMLDivElement>(null);
  const plans = useMemo(() => listReadingPlans(), [revision]);
  const activity = useMemo(() => allActivity(books), [books, revision]);
  const booksById = useMemo(() => new Map(books.map((book) => [book.id, book])), [books]);
  const monthKey = `${anchor.getFullYear()}-${String(anchor.getMonth() + 1).padStart(2, "0")}`;
  const monthActivity = activity.filter((entry) => entry.date.startsWith(monthKey));
  const sessions = monthActivity.reduce((total, entry) => total + entry.sessions, 0);
  const bookCount = new Set(monthActivity.map((entry) => entry.bookId)).size;

  useEffect(() => {
    const update = () => setRevision((value) => value + 1);
    window.addEventListener("arrakis-reading-plans-change", update);
    return () => window.removeEventListener("arrakis-reading-plans-change", update);
  }, []);

  useEffect(() => {
    if (!remindersOpen) return;
    const close = (event: PointerEvent) => { if (!reminderPopover.current?.contains(event.target as Node)) setRemindersOpen(false); };
    window.setTimeout(() => document.addEventListener("pointerdown", close));
    return () => document.removeEventListener("pointerdown", close);
  }, [remindersOpen]);

  const rangeTitle = view === "month"
    ? anchor.toLocaleDateString(undefined, { month: "long", year: "numeric" })
    : (() => { const days = weekDates(anchor); const first = days[0]; const last = days[6]; return first.getMonth() === last.getMonth() ? `${first.toLocaleDateString(undefined, { month: "long" })} ${first.getDate()}–${last.getDate()}, ${last.getFullYear()}` : `${first.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${last.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`; })();

  function move(amount: number) {
    setAnchor((current) => view === "week" ? addDays(current, amount * 7) : new Date(current.getFullYear(), current.getMonth() + amount, 1));
  }

  function openCreate(date: string, time = "19:00") {
    setSelectedDate(date);
    setSelectedPlan(undefined);
    setDraft({ date, time });
  }

  function savePlan(input: ReadingPlanInput) {
    if (draft?.plan) updateReadingPlan(draft.plan.id, input);
    else createReadingPlan(input);
    setDraft(undefined);
    setRevision((value) => value + 1);
  }

  async function toggleReminders(enabled: boolean) {
    setReminderError("");
    if (!enabled) { disableReadingReminders(); setReminders(getReminderPreferences()); return; }
    if (!await enableReadingReminders(reminders.defaultMinutes)) setReminderError("Notifications were not allowed in system settings.");
    setReminders(getReminderPreferences());
  }

  return <section className="reading-calendar-page">
    <div className="calendar-command-row">
      <ReadingGoal books={books} />
      <div className="calendar-summary"><div><strong>{new Set(monthActivity.map((entry) => entry.date)).size}</strong><span>days read</span></div><i /><div><strong>{streakLength(new Set(activity.map((entry) => entry.date)))}</strong><span>day streak</span></div><i /><div><strong>{sessions}</strong><span>sessions</span></div><i /><div><strong>{bookCount}</strong><span>books</span></div></div>
    </div>

    <div className="calendar-toolbar">
      <div className="calendar-period"><button onClick={() => move(-1)} aria-label={`Previous ${view}`}><CaretLeftIcon /></button><button className="calendar-today" onClick={() => { setAnchor(new Date()); setSelectedDate(dateKey(Date.now())); }}>Today</button><button onClick={() => move(1)} aria-label={`Next ${view}`}><CaretRightIcon /></button><h2>{rangeTitle}</h2></div>
      <div className="calendar-tools"><div className="calendar-view-switch"><button className={view === "week" ? "selected" : ""} onClick={() => { setView("week"); setAnchor(dateFromKey(selectedDate)); }}>Week</button><button className={view === "month" ? "selected" : ""} onClick={() => { setView("month"); setAnchor(dateFromKey(selectedDate)); }}>Month</button></div>
        <div className="reminder-control" ref={reminderPopover}><Button variant="secondary" className={reminders.enabled ? "active" : ""} aria-expanded={remindersOpen} onClick={() => setRemindersOpen((open) => !open)}><BellIcon size={15} /> {reminders.enabled ? `${reminders.defaultMinutes} min` : "Reminders"}</Button>{remindersOpen && <div className="reminder-popover"><small>READING REMINDERS</small><label><span>Notify me before planned reading</span><input type="checkbox" checked={reminders.enabled} onChange={(event) => void toggleReminders(event.target.checked)} /></label><label className="reminder-notice-field"><span>Default notice</span><Select ariaLabel="Default reminder notice" value={String(reminders.defaultMinutes)} options={[0, 5, 10, 15, 30].map((minutes) => ({ value: String(minutes), label: minutes ? `${minutes} minutes before` : "At start time" }))} onChange={(value) => { const next = { ...reminders, defaultMinutes: Number(value) }; saveReminderPreferences(next); setReminders(next); }} /></label><p>{reminders.enabled ? "Reminders arrive while Arrakis is running or hidden." : "Choose your notice period, then enable reminders when you are ready."}</p>{reminderError && <em>{reminderError}</em>}</div>}</div>
        <Button variant="primary" onClick={() => openCreate(selectedDate)} disabled={!books.length}><PlusIcon size={13} /> Plan reading</Button>
      </div>
    </div>

    {view === "week"
      ? <CalendarWeek anchor={startOfWeek(anchor)} books={books} plans={plans} activity={activity} onCreate={openCreate} onSelect={(plan) => { setDraft(undefined); setSelectedPlan(plan); setSelectedDate(plan.date); }} />
      : <CalendarMonth month={anchor} books={books} plans={plans} activity={activity} selectedDate={selectedDate} onDate={(date) => { setSelectedDate(date); setAnchor(dateFromKey(date)); }} onSelect={(plan) => { setDraft(undefined); setSelectedPlan(plan); setSelectedDate(plan.date); }} />}

    {draft && <ReadingPlanForm books={books} date={draft.date} time={draft.time} plan={draft.plan} onCancel={() => setDraft(undefined)} onSave={savePlan} />}
    {selectedPlan && <ReadingEventPopover plan={selectedPlan} book={booksById.get(selectedPlan.bookId)} activity={activity} onClose={() => setSelectedPlan(undefined)} onOpen={() => { const book = booksById.get(selectedPlan.bookId); if (book) onOpen(book); }} onEdit={() => { setDraft({ date: selectedPlan.date, time: selectedPlan.time, plan: selectedPlan }); setSelectedPlan(undefined); }} onStatus={(status) => { setReadingPlanStatus(selectedPlan.id, status); setSelectedPlan(undefined); setRevision((value) => value + 1); }} onDelete={() => { deleteReadingPlan(selectedPlan.id); setSelectedPlan(undefined); setRevision((value) => value + 1); }} />}
  </section>;
}
