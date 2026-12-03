import { useEffect, useMemo, useRef, useState } from "react";
import { BookCollection, BookRecord } from "../types/book";
import { useObjectUrl } from "./useObjectUrl";

type ShelfProps = {
  books: BookRecord[];
  collections: BookCollection[];
  onOpen: (book: BookRecord) => void;
};

type ShelfEntry = {
  book: BookRecord;
  index: number;
  slotWidth: number;
  section?: Pick<BookCollection, "name" | "color">;
};

function arrangeBooks(books: BookRecord[], collections: BookCollection[]) {
  const assigned = new Set<string>();
  const groups: Array<{ books: BookRecord[]; section?: Pick<BookCollection, "name" | "color"> }> = [];
  for (const collection of collections) {
    const members = books.filter((book) => collection.bookIds.includes(book.id) && !assigned.has(book.id));
    if (!members.length) continue;
    members.forEach((book) => assigned.add(book.id));
    groups.push({ books: members, section: collection });
  }
  const ungrouped = books.filter((book) => !assigned.has(book.id));
  if (ungrouped.length) groups.push({ books: ungrouped });

  let index = 0;
  return groups.flatMap((group) => group.books.map((book, groupIndex) => {
    const hash = [...book.title].reduce((sum, character) => sum + character.charCodeAt(0), 0);
    const closesCluster = groupIndex === group.books.length - 1 || (groupIndex + 1) % 4 === 0;
    const entry = { book, index, slotWidth: 144 + hash % 13 + (closesCluster ? 28 : 0), section: groupIndex === 0 ? group.section : undefined };
    index += 1;
    return entry;
  }));
}

export function Shelf({ books, collections, onOpen }: ShelfProps) {
  const caseRef = useRef<HTMLDivElement>(null);
  const [usableWidth, setUsableWidth] = useState(960);

  useEffect(() => {
    const bookcase = caseRef.current;
    if (!bookcase) return;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.max(150, entry.contentRect.width - 72);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setUsableWidth((current) => current === next ? current : next));
    });
    observer.observe(bookcase);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, []);

  const entries = useMemo(() => arrangeBooks(books, collections), [books, collections]);
  const rows = useMemo(() => {
    const packed = entries.reduce<ShelfEntry[][]>((result, entry) => {
      const row = result[result.length - 1];
      const used = row?.reduce((total, item) => total + item.slotWidth, 0) ?? 0;
      if (!row || used + entry.slotWidth > usableWidth) result.push([entry]);
      else row.push(entry);
      return result;
    }, []);
    const last = packed[packed.length - 1];
    const previous = packed[packed.length - 2];
    while (last?.length < 2 && previous?.length > 3) {
      const moved = previous.pop();
      if (moved) last.unshift(moved);
    }
    return packed;
  }, [entries, usableWidth]);

  return <div className="shelf-room"><div className="bookcase" ref={caseRef}><div className="bookcase-crown" /><div className="bookcase-body">{rows.map((row, rowIndex) => <div className="bookcase-row" key={rowIndex}><div className="shelf-books">{row.map((entry, bookIndex) => <div className="shelf-position" key={entry.book.id} style={{ "--slot-width": `${entry.slotWidth}px` } as React.CSSProperties}>{entry.section && <span className="shelf-section-tag" style={{ "--section-color": entry.section.color } as React.CSSProperties}><i />{entry.section.name}</span>}<ShelfBook book={entry.book} onOpen={() => onOpen(entry.book)} />{bookIndex < row.length - 1 && <span className="book-marker" aria-hidden="true"><b>{String(entry.index + 1).padStart(2, "0")}</b></span>}</div>)}<span className="bookend" aria-hidden="true" /></div><div className="shelf-board" /></div>)}</div><div className="bookcase-base" /></div></div>;
}

type ShelfBookProps = {
  book: BookRecord;
  onOpen: () => void;
};

function ShelfBook({ book, onOpen }: ShelfBookProps) {
  const coverUrl = useObjectUrl(book.cover, book.coverType);
  const depth = Math.round(7 + Math.min(13, Math.log2(Math.max(book.fileSize, 1) / 100_000 + 1) * 2.2));
  const characterSum = [...book.title].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const height = 172 + characterSum % 25;
  const width = 110 + characterSum % 17;
  const lean = (characterSum % 7 - 3) * 0.42;

  return <article className="shelf-book" style={{ "--book-depth": `${depth}px`, "--book-accent": book.accent, "--book-height": `${height}px`, "--book-width": `${width}px`, "--book-lean": `${lean}deg` } as React.CSSProperties}><button className="book-object" onClick={onOpen} aria-label={`Open ${book.title}`}><span className="book-pages" /><span className="book-cover">{coverUrl ? <img src={coverUrl} alt="" /> : <><small>{book.author}</small><strong>{book.title}</strong></>}</span></button>{book.progress > 0 && <div className="book-progress"><i style={{ width: `${Math.round(book.progress * 100)}%` }} /></div>}</article>;
}
