import { useEffect, useRef, useState } from "react";
import { BookCollection, BookRecord } from "../types/book";
import { useObjectUrl } from "./useObjectUrl";

type ShelfProps = {
  books: BookRecord[];
  collections: BookCollection[];
  onOpen: (book: BookRecord) => void;
  onRemove: (book: BookRecord) => void;
  onToggleCollection: (collectionId: string, bookId: string) => Promise<void>;
};

export function Shelf({ books, collections, onOpen, onRemove, onToggleCollection }: ShelfProps) {
  const caseRef = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(6);

  useEffect(() => {
    const bookcase = caseRef.current;
    if (!bookcase) return;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const usableWidth = Math.max(150, entry.contentRect.width - 84);
      const next = Math.max(1, Math.floor(usableWidth / 164));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setCapacity((current) => current === next ? current : next));
    });
    observer.observe(bookcase);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, []);

  const rows: BookRecord[][] = [];
  for (let index = 0; index < books.length; index += capacity) rows.push(books.slice(index, index + capacity));

  return <div className="shelf-room"><div className="bookcase" ref={caseRef}><div className="bookcase-crown" /><div className="bookcase-body">{rows.map((row, rowIndex) => <div className="bookcase-row" key={rowIndex}><div className="shelf-books">{row.map((book, bookIndex) => <div className="shelf-position" key={book.id}><ShelfBook book={book} collections={collections} onOpen={() => onOpen(book)} onRemove={() => onRemove(book)} onToggleCollection={(collectionId) => onToggleCollection(collectionId, book.id)} />{bookIndex < row.length - 1 && <span className="book-marker" aria-hidden="true"><b>{String(rowIndex * capacity + bookIndex + 1).padStart(2, "0")}</b></span>}</div>)}<span className="bookend" aria-hidden="true" /></div><div className="shelf-board" /></div>)}</div><div className="bookcase-base" /></div></div>;
}

type ShelfBookProps = {
  book: BookRecord;
  collections: BookCollection[];
  onOpen: () => void;
  onRemove: () => void;
  onToggleCollection: (collectionId: string) => Promise<void>;
};

function ShelfBook({ book, collections, onOpen, onRemove, onToggleCollection }: ShelfBookProps) {
  const coverUrl = useObjectUrl(book.cover, book.coverType);
  const menu = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const depth = Math.round(7 + Math.min(13, Math.log2(Math.max(book.fileSize, 1) / 100_000 + 1) * 2.2));
  const characterSum = [...book.title].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const height = 176 + characterSum % 18;
  const width = 116 + characterSum % 9;
  const lean = (characterSum % 5 - 2) * 0.35;

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) {
        setMenuOpen(false);
        setConfirmingRemove(false);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  function removeFromShelf() {
    onRemove();
    setMenuOpen(false);
    setConfirmingRemove(false);
  }

  return <article className={`shelf-book ${menuOpen ? "actions-open" : ""}`} style={{ "--book-depth": `${depth}px`, "--book-accent": book.accent, "--book-height": `${height}px`, "--book-width": `${width}px`, "--book-lean": `${lean}deg` } as React.CSSProperties}><button className="book-object" onClick={onOpen} aria-label={`Open ${book.title}`}><span className="book-pages" /><span className="book-cover">{coverUrl ? <img src={coverUrl} alt="" /> : <><small>{book.author}</small><strong>{book.title}</strong></>}</span></button><div className="book-caption"><div><strong>{book.title}</strong><span>{book.author}</span></div></div><div className="book-actions" ref={menu}><button className="book-actions-trigger" onClick={() => { setMenuOpen((open) => !open); setConfirmingRemove(false); }} aria-label={`Actions for ${book.title}`} aria-expanded={menuOpen}>•••</button>{menuOpen && <div className="book-actions-menu">{confirmingRemove ? <><p>Remove this book?</p><div><button onClick={() => setConfirmingRemove(false)}>Cancel</button><button className="danger" onClick={removeFromShelf}>Remove</button></div></> : <><button onClick={onOpen}>Open book</button><div className="book-collection-options"><small>COLLECTIONS</small>{collections.length ? collections.map((collection) => { const included = collection.bookIds.includes(book.id); return <button key={collection.id} onClick={() => onToggleCollection(collection.id)}><span><b style={{ background: collection.color }} />{collection.name}</span><i className={included ? "included" : ""}>{included ? "✓" : ""}</i></button>; }) : <p>Create a collection from the sidebar.</p>}</div><button className="danger" onClick={() => setConfirmingRemove(true)}>Remove from shelf</button></>}</div>}</div>{book.progress > 0 && <div className="book-progress"><i style={{ width: `${Math.round(book.progress * 100)}%` }} /></div>}</article>;
}
