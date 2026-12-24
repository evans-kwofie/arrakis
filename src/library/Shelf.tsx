import { useEffect, useMemo, useRef, useState } from "react";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/icons/DotsThree";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/icons/DotsSixVertical";
import { BookCollection, BookRecord } from "../types/book";
import { Button } from "../ui/Button";
import { useObjectUrl } from "./useObjectUrl";
import "./ShelfActions.css";

type ShelfProps = {
  books: BookRecord[];
  collections: BookCollection[];
  onOpen: (book: BookRecord) => void;
  onDelete: (id: string) => Promise<void>;
  onReorder: (ids: string[]) => Promise<void>;
  disabled?: boolean;
};
type DropTarget = { id: string; after: boolean };
type PointerDrag = { id: string; x: number; y: number; startX: number; startY: number; started: boolean };
const BOOKS_PER_ROW = 8;

export function Shelf({ books, collections, onOpen, onDelete, onReorder, disabled = false }: ShelfProps) {
  const caseRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const pointer = useRef<PointerDrag | undefined>(undefined);
  const dropRef = useRef<DropTarget | undefined>(undefined);
  const [usableWidth, setUsableWidth] = useState(960);
  const [dragging, setDragging] = useState<string>();
  const [drop, setDrop] = useState<DropTarget>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [menu, setMenu] = useState<{ book: BookRecord; x: number; y: number }>();
  const [deleting, setDeleting] = useState<BookRecord>();
  const locked = disabled || busy;

  useEffect(() => {
    const bookcase = caseRef.current;
    if (!bookcase) return;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.max(150, entry.contentRect.width - 48);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setUsableWidth(current => current === next ? current : next));
    });
    observer.observe(bookcase);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, []);

  function clearDrag() { pointer.current = undefined; dropRef.current = undefined; setDragging(undefined); setDrop(undefined); }
  function focusTrigger() {
    requestAnimationFrame(() => {
      if (triggerRef.current?.isConnected) triggerRef.current.focus();
      else caseRef.current?.querySelector<HTMLButtonElement>(".book-object")?.focus();
    });
  }
  function closeMenu() { setMenu(undefined); focusTrigger(); }
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const outside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !triggerRef.current?.contains(event.target as Node)) setMenu(undefined);
    };
    const scroll = () => setMenu(undefined);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", scroll);
    document.addEventListener("scroll", scroll, true);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("resize", scroll); document.removeEventListener("scroll", scroll, true); };
  }, [menu]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => { if (event.key === "Escape") clearDrag(); };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, []);

  function targetAt(x: number, y: number) {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-shelf-id]");
    if (!element || !caseRef.current?.contains(element)) { dropRef.current = undefined; setDrop(undefined); return; }
    const bounds = element.getBoundingClientRect();
    const target = { id: element.dataset.shelfId!, after: x > bounds.left + bounds.width / 2 };
    dropRef.current = target; setDrop(current => current?.id === target.id && current.after === target.after ? current : target);
  }
  useEffect(() => {
    if (!dragging || !pointer.current?.started) return;
    let frame = 0;
    const scroll = () => {
      const drag = pointer.current, container = caseRef.current?.closest<HTMLElement>(".library-main");
      if (!drag?.started || !container) return;
      const bounds = container.getBoundingClientRect();
      const speed = drag.y < bounds.top + 48 ? -10 : drag.y > bounds.bottom - 48 ? 10 : 0;
      if (speed) { container.scrollTop += speed; targetAt(drag.x, drag.y); }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [dragging]);

  async function move(id: string, target: DropTarget) {
    clearDrag();
    if (locked || id === target.id) return;
    const ids = books.map(book => book.id).filter(bookId => bookId !== id);
    const targetIndex = ids.indexOf(target.id);
    if (targetIndex < 0 || !books.some(book => book.id === id)) return;
    ids.splice(targetIndex + (target.after ? 1 : 0), 0, id);
    if (ids.every((bookId, index) => bookId === books[index].id)) return;
    setBusy(true); setError("");
    try {
      await onReorder(ids);
      setAnnouncement(`Moved ${books.find(book => book.id === id)?.title} to position ${ids.indexOf(id) + 1}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The shelf order could not be saved. Try again."); }
    finally {
      setBusy(false);
      requestAnimationFrame(() => caseRef.current?.querySelector<HTMLButtonElement>(`[data-shelf-id="${CSS.escape(id)}"] .shelf-drag-handle`)?.focus());
    }
  }
  function moveBy(id: string, direction: number) {
    const index = books.findIndex(book => book.id === id), target = books[index + direction];
    if (target) void move(id, { id: target.id, after: direction > 0 });
  }

  // Preserve the saved order across collection boundaries. Labels identify a
  // collection without grouping books back together after a drag.
  const entries = useMemo(() => books.map((book, index) => {
    const collection = collections.find(item => item.bookIds.includes(book.id));
    const previous = index > 0 ? collections.find(item => item.bookIds.includes(books[index - 1].id)) : undefined;
    return { book, index, section: collection?.id !== previous?.id ? collection : undefined };
  }), [books, collections]);
  const rows = useMemo(() => {
    const grouped: Array<typeof entries> = [];
    for (let i = 0; i < entries.length; i += BOOKS_PER_ROW) grouped.push(entries.slice(i, i + BOOKS_PER_ROW));
    return grouped;
  }, [entries]);
  const slotWidth = usableWidth / BOOKS_PER_ROW;

  return <div className="shelf-room">
    <p className="shelf-help">Drag books to reorder. Use ⋯ for book actions.</p>
    <span className="visually-hidden" id="shelf-drag-help">Drag to move this book, or use the left and right arrow keys.</span>
    <span className="visually-hidden" role="status">{announcement}</span>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="bookcase" ref={caseRef} aria-busy={busy}><div className="bookcase-crown" /><div className="bookcase-body">{rows.map((row, rowIndex) => <div className="bookcase-row" key={rowIndex}><div className="shelf-books">{row.map((entry, bookIndex) => <div
      className={`shelf-position ${dragging === entry.book.id ? "is-dragging" : ""} ${drop?.id === entry.book.id && dragging !== entry.book.id ? (drop.after ? "drop-after" : "drop-before") : ""}`}
      key={entry.book.id} data-shelf-id={entry.book.id} style={{ "--slot-width": `${slotWidth}px` } as React.CSSProperties}
      onDragOver={event => { if (!dragging || locked) return; event.preventDefault(); event.dataTransfer.dropEffect = "move"; targetAt(event.clientX, event.clientY); }}
      onDrop={event => { if (!dragging || locked) return; event.preventDefault(); const target = dropRef.current; if (target) void move(dragging, target); else clearDrag(); }}
    >{entry.section && <span className="shelf-section-tag" style={{ "--section-color": entry.section.color } as React.CSSProperties}><i />{entry.section.name}</span>}
      <ShelfBook book={entry.book} disabled={locked} onOpen={() => { if (!dragging) onOpen(entry.book); }} onDragStart={event => {
        if (locked) { event.preventDefault(); return; } setMenu(undefined); setDragging(entry.book.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", entry.book.id);
      }} onDragEnd={clearDrag} />
      <div className="shelf-book-actions">
        <button className="shelf-drag-handle" disabled={locked} aria-label={`Move ${entry.book.title}`} aria-describedby="shelf-drag-help" title="Drag to reorder; arrow keys move left or right"
          onKeyDown={event => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); moveBy(entry.book.id, event.key === "ArrowLeft" ? -1 : 1); } }}
          onPointerDown={event => { if (event.button !== 0 || locked) return; setMenu(undefined); pointer.current = { id: entry.book.id, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, started: false }; event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={event => { const drag = pointer.current; if (!drag || drag.id !== entry.book.id) return; drag.x = event.clientX; drag.y = event.clientY; if (!drag.started && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= 6) { drag.started = true; setDragging(drag.id); } if (drag.started) targetAt(drag.x, drag.y); }}
          onPointerUp={event => { const drag = pointer.current, target = dropRef.current; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); if (drag?.started && target) void move(drag.id, target); else clearDrag(); }}
          onPointerCancel={clearDrag} onLostPointerCapture={clearDrag}
        ><DotsSixVerticalIcon size={16} aria-hidden="true" /></button>
        <button disabled={locked} aria-label={`Actions for ${entry.book.title}`} title="Book actions" aria-haspopup="menu" aria-expanded={menu?.book.id === entry.book.id} onClick={event => {
          triggerRef.current = event.currentTarget;
          if (menu?.book.id === entry.book.id) { closeMenu(); return; }
          const rect = event.currentTarget.getBoundingClientRect();
          setMenu({ book: entry.book, x: Math.max(8, Math.min(rect.left, window.innerWidth - 220)), y: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 190)) });
        }}><DotsThreeIcon size={19} weight="bold" aria-hidden="true" /></button>
      </div>
      {bookIndex < row.length - 1 && <span className="book-marker" aria-hidden="true"><b>{String(entry.index + 1).padStart(2, "0")}</b></span>}
    </div>)}<span className="bookend" aria-hidden="true" /></div><div className="shelf-board" /></div>)}</div><div className="bookcase-base" /></div>
    {menu && <div className="shelf-action-menu" ref={menuRef} role="menu" aria-label={`Actions for ${menu.book.title}`} style={{ left: menu.x, top: menu.y }} onKeyDown={event => {
      if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); closeMenu(); }
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault(); const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        items[event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length]?.focus();
      }
    }}>
      <strong>{menu.book.title}</strong>
      <button role="menuitem" onClick={() => { onOpen(menu.book); setMenu(undefined); }}>Open book</button>
      <button role="menuitem" disabled={books[0]?.id === menu.book.id} onClick={() => { moveBy(menu.book.id, -1); closeMenu(); }}>Move earlier</button>
      <button role="menuitem" disabled={books[books.length - 1]?.id === menu.book.id} onClick={() => { moveBy(menu.book.id, 1); closeMenu(); }}>Move later</button>
      <button role="menuitem" className="shelf-delete-action" onClick={() => { setDeleting(menu.book); setMenu(undefined); }}>Delete book…</button>
    </div>}
    {deleting && <DeleteBookDialog book={deleting} onClose={() => { setDeleting(undefined); focusTrigger(); }} onDelete={onDelete} />}
  </div>;
}

function ShelfBook({ book, disabled, onOpen, onDragStart, onDragEnd }: { book: BookRecord; disabled: boolean; onOpen: () => void; onDragStart: React.DragEventHandler; onDragEnd: React.DragEventHandler }) {
  const coverUrl = useObjectUrl(book.cover, book.coverType);
  const depth = Math.round(7 + Math.min(13, Math.log2(Math.max(book.fileSize, 1) / 100_000 + 1) * 2.2));
  const characterSum = [...book.title].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const height = 172 + characterSum % 25, width = 110 + characterSum % 17, lean = (characterSum % 7 - 3) * 0.42;
  return <article className="shelf-book" style={{ "--book-depth": `${depth}px`, "--book-accent": book.accent, "--book-height": `${height}px`, "--book-width": `${width}px`, "--book-lean": `${lean}deg` } as React.CSSProperties}><button className="book-object" draggable={!disabled} onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onOpen} aria-label={`Open ${book.title}`} title={book.title}><span className="book-pages" /><span className="book-cover">{coverUrl ? <img src={coverUrl} alt="" draggable={false} /> : <><small>{book.author}</small><strong>{book.title}</strong></>}</span></button>{book.progress > 0 && <div className="book-progress"><i style={{ width: `${Math.round(book.progress * 100)}%` }} /></div>}</article>;
}

function DeleteBookDialog({ book, onClose, onDelete }: { book: BookRecord; onClose: () => void; onDelete: (id: string) => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { ref.current?.showModal(); }, []);
  async function confirm() {
    setBusy(true); setError("");
    try { await onDelete(book.id); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The book could not be deleted. Try again."); setBusy(false); }
  }
  return <dialog ref={ref} className="shelf-delete-dialog" aria-labelledby="delete-book-title" aria-describedby="delete-book-description" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2 id="delete-book-title">Delete “{book.title}”?</h2>
    <p id="delete-book-description">This removes the book from your library and collections, along with its reading progress, notes, review and reading plans. Your original file stays on your computer.</p>
    {error && <p role="alert">{error}</p>}
    <footer><Button autoFocus disabled={busy} onClick={onClose}>Cancel</Button><Button variant="danger" disabled={busy} onClick={() => void confirm()}>{busy ? "Deleting…" : "Delete book"}</Button></footer>
  </dialog>;
}
