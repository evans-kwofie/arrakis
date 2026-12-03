import { useState } from "react";

type Props = {
  finishedAt?: number;
  onChange: (finishedAt?: number) => Promise<void>;
};

export function FinishedBookAction({ finishedAt, onChange }: Props) {
  const [pending, setPending] = useState(false);
  const date = finishedAt
    ? new Date(finishedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
    : undefined;

  async function toggle() {
    setPending(true);
    try { await onChange(finishedAt ? undefined : Date.now()); }
    finally { setPending(false); }
  }

  return <button className={`finished-book-action ${finishedAt ? "is-finished" : ""}`} type="button" aria-pressed={Boolean(finishedAt)} disabled={pending} onClick={() => void toggle()}>
    <span className="finished-book-circle" aria-hidden="true">{finishedAt && "✓"}</span>
    <span className="finished-book-copy"><strong>{finishedAt ? "Finished" : "Mark as finished"}</strong>{date && <small>{date}</small>}</span>
  </button>;
}
