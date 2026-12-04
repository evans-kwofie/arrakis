import { useEffect, useState } from "react";
import { BookRecord } from "../types/book";
import "./BookReviewDialog.css";
import "./BookReviewDialogTheme.css";

type Props = {
  book: BookRecord;
  onClose: () => void;
  onSave: (rating?: number, review?: string) => Promise<void>;
};

export function BookReviewDialog({ book, onClose, onSave }: Props) {
  const [rating, setRating] = useState(book.rating ?? 0);
  const [review, setReview] = useState(book.review ?? "");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  async function save() {
    setSaving(true);
    try { await onSave(rating || undefined, review); }
    finally { setSaving(false); }
  }

  return <div className="review-dialog-shell" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="review-dialog" role="dialog" aria-modal="true" aria-labelledby="review-title">
      <header><small>FINISHED BOOK</small><h2 id="review-title">How was it?</h2><p><strong>{book.title}</strong>{book.author && <> by {book.author}</>}</p></header>
      <div className="review-stars" role="radiogroup" aria-label="Rating out of five">{[1, 2, 3, 4, 5].map((star) => <button key={star} type="button" className={star <= rating ? "selected" : ""} role="radio" aria-checked={star === rating} aria-label={`${star} ${star === 1 ? "star" : "stars"}`} onClick={() => setRating(rating === star ? 0 : star)}>★</button>)}</div>
      <label><span>A few words, if you want</span><textarea value={review} onChange={(event) => setReview(event.target.value)} placeholder="What stayed with you?" autoFocus={Boolean(book.review)} /></label>
      <footer><button className="review-later" type="button" onClick={onClose}>Not now</button><button className="review-save" type="button" disabled={saving || (!rating && !review.trim())} onClick={() => void save()}>{saving ? "Saving…" : "Save review"}</button></footer>
    </section>
  </div>;
}
