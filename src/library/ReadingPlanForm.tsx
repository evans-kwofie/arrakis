import { useEffect, useRef, useState } from "react";
import { ReadingPlan, ReadingPlanInput } from "../data/readingPlans";
import { getReminderPreferences } from "../data/readingReminders";
import { BookRecord } from "../types/book";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";

export function ReadingPlanForm({ books, date, time, plan, onCancel, onSave }: { books: BookRecord[]; date: string; time: string; plan?: ReadingPlan; onCancel: () => void; onSave: (input: ReadingPlanInput) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const preferences = getReminderPreferences();
  const [bookId, setBookId] = useState(plan?.bookId ?? books[0]?.id ?? "");
  const [readingDate, setReadingDate] = useState(plan?.date ?? date);
  const [readingTime, setReadingTime] = useState(plan?.time ?? time);
  const [duration, setDuration] = useState(plan?.duration ?? 30);
  const [reminder, setReminder] = useState<number | null>(plan?.reminderMinutes ?? null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => { if (!formRef.current?.contains(event.target as Node)) onCancel(); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onCancel(); };
    window.setTimeout(() => document.addEventListener("pointerdown", onPointerDown));
    window.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("pointerdown", onPointerDown); window.removeEventListener("keydown", onKeyDown); };
  }, [onCancel]);

  return <form ref={formRef} className="reading-plan-popover" role="dialog" aria-label="Plan reading" onSubmit={(event) => { event.preventDefault(); if (bookId) onSave({ bookId, date: readingDate, time: readingTime, duration, reminderMinutes: reminder }); }}>
    <header><div><small>{plan ? "EDIT READING BLOCK" : "NEW READING BLOCK"}</small><strong>{plan ? "Adjust this appointment" : "Make time for a book"}</strong></div><button type="button" onClick={onCancel}>×</button></header>
    <label><span>Book</span><Select ariaLabel="Book" value={bookId} options={books.map((book) => ({ value: book.id, label: `${book.title} — ${book.author}` }))} onChange={setBookId} /></label>
    <div className="plan-form-row"><label><span>Date</span><input type="date" value={readingDate} onChange={(event) => setReadingDate(event.target.value)} /></label><label><span>Start</span><input type="time" value={readingTime} onChange={(event) => setReadingTime(event.target.value)} /></label></div>
    <div className="plan-form-row"><label><span>Duration</span><Select ariaLabel="Reading duration" value={String(duration)} options={[15, 30, 45, 60, 90, 120].map((minutes) => ({ value: String(minutes), label: `${minutes} minutes` }))} onChange={(value) => setDuration(Number(value))} /></label><label><span>Reminder</span><Select ariaLabel="Reading reminder" value={reminder == null ? "default" : String(reminder)} options={[{ value: "default", label: preferences.enabled ? `Default · ${preferences.defaultMinutes} min` : "No reminder" }, ...[0, 5, 10, 15, 30].map((minutes) => ({ value: String(minutes), label: minutes ? `${minutes} min before` : "At start time" }))]} onChange={(value) => setReminder(value === "default" ? null : Number(value))} /></label></div>
    <footer><Button variant="ghost" size="small" type="button" onClick={onCancel}>Cancel</Button><Button variant="primary" size="small" type="submit">{plan ? "Save changes" : "Plan reading"}</Button></footer>
  </form>;
}
