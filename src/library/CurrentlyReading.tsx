import { BookRecord } from "../types/book";
import { useObjectUrl } from "./useObjectUrl";

export function CurrentlyReading({ books, onOpen }: { books: BookRecord[]; onOpen: (book: BookRecord) => void }) {
  return <section className="currently-reading" aria-labelledby="currently-reading-title">
    <header><div><small>IN PROGRESS</small><h2 id="currently-reading-title">Currently reading</h2></div><span>{books.length === 1 ? "One book underway" : `${books.length} books underway`}</span></header>
    <div className="reading-strip">{books.map((book) => <ReadingCard key={book.id} book={book} onOpen={() => onOpen(book)} />)}</div>
  </section>;
}

function ReadingCard({ book, onOpen }: { book: BookRecord; onOpen: () => void }) {
  const coverUrl = useObjectUrl(book.cover, book.coverType);
  const percent = Math.max(1, Math.min(99, Math.round(book.progress * 100)));
  return <article className="reading-card" style={{ "--book-accent": book.accent } as React.CSSProperties}>
    <button className="reading-cover" onClick={onOpen} aria-label={`Continue reading ${book.title}`}>
      {coverUrl ? <img src={coverUrl} alt="" /> : <><small>{book.author}</small><strong>{book.title}</strong></>}
    </button>
    <div className="reading-card-copy"><div><small>{book.format} · {percent}% READ</small><h3 title={book.title}>{book.title}</h3><p>{book.author}</p></div><div className="reading-card-progress" aria-label={`${percent}% read`}><i style={{ width: `${percent}%` }} /></div><button onClick={onOpen}>Continue <span>→</span></button></div>
  </article>;
}
