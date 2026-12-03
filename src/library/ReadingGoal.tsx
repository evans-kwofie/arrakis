import { useEffect, useRef, useState } from "react";
import { BookRecord } from "../types/book";
import { getReadingGoal, saveReadingGoal } from "../data/readingGoal";

export function ReadingGoal({ books }: { books: BookRecord[] }) {
  const year = new Date().getFullYear();
  const [target, setTarget] = useState(() => getReadingGoal(year)?.target ?? 0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(target || 24);
  const popover = useRef<HTMLFormElement>(null);
  const completed = books.filter((book) => book.progress >= .98 && new Date(book.lastReadAt ?? book.importedAt).getFullYear() === year).length;
  const percentage = target ? Math.min(100, completed / target * 100) : 0;

  useEffect(() => {
    if (!editing) return;
    const close = (event: PointerEvent) => { if (!popover.current?.contains(event.target as Node)) setEditing(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [editing]);

  return <div className="reading-goal" style={{ "--goal-progress": `${percentage}%` } as React.CSSProperties}>
    <button onClick={(event) => { event.stopPropagation(); setEditing((open) => !open); }}>
      <span><small>{year} READING GOAL</small><strong>{target ? <>{completed}<i> / {target} books</i></> : "Set your goal"}</strong></span>
      <b>{target ? `${Math.round(percentage)}%` : "＋"}</b>
    </button>
    <div className="reading-goal-track"><i /></div>
    {editing && <form ref={popover} className="goal-popover" onSubmit={(event) => { event.preventDefault(); const value = Math.max(1, Math.round(draft)); saveReadingGoal({ year, target: value }); setTarget(value); setEditing(false); }}>
      <small>AN INTENTION FOR {year}</small><strong>How many books would you like to finish?</strong>
      <label><input autoFocus type="number" min="1" max="500" value={draft} onChange={(event) => setDraft(Number(event.target.value))} /><span>books</span></label>
      <button type="submit">Save goal</button>
    </form>}
  </div>;
}
