import { useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon } from "@phosphor-icons/react/dist/icons/Check";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/icons/DotsThree";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/icons/DotsSixVertical";
import { BookCollection, BookRecord } from "../types/book";
import type { MembershipChange } from "../data/library";
import { Button } from "../ui/Button";
import { hasShortcutModifier, modifierLabel } from "../ui/platform";
import { useObjectUrl } from "./useObjectUrl";
import "./ShelfActions.css";

/** Where a dragged book is: the sidebar's edge (opens it), the sidebar, or the shelf. */
export type BookDragState = { zone: "edge" | "sidebar" | "shelf"; collectionId?: string };

type ShelfProps = {
  books: BookRecord[];
  collections: BookCollection[];
  activeCollection?: BookCollection;
  onOpen: (book: BookRecord) => void;
  onDelete: (ids: string[]) => Promise<void>;
  onReorder: (ids: string[]) => Promise<void>;
  onUpdateMembership: (changes: MembershipChange[]) => Promise<void>;
  onDragState?: (state?: BookDragState) => void;
  disabled?: boolean;
};
type DropTarget = { id: string; after: boolean };
type PointerDrag = { id: string; x: number; y: number; startX: number; startY: number; started: boolean };
type MenuKind = "book" | "add" | "move";
type MenuState = { kind: MenuKind; ids: string[]; x: number; y?: number; bottom?: number };
const BOOKS_PER_ROW = 8;
const MENU_WIDTH = 228;

export function Shelf({ books, collections, activeCollection, onOpen, onDelete, onReorder, onUpdateMembership, onDragState, disabled = false }: ShelfProps) {
  const caseRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const pointer = useRef<PointerDrag | undefined>(undefined);
  const dropRef = useRef<DropTarget | undefined>(undefined);
  const collectionDropRef = useRef<string | undefined>(undefined);
  const dragIdsRef = useRef<string[]>([]);
  const anchorRef = useRef<string | undefined>(undefined);
  const onDragStateRef = useRef(onDragState);
  onDragStateRef.current = onDragState;
  const [usableWidth, setUsableWidth] = useState(960);
  const [dragIds, setDragIds] = useState<string[]>([]);
  const [drop, setDrop] = useState<DropTarget>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [notice, setNotice] = useState("");
  const [menu, setMenu] = useState<MenuState>();
  const [deleting, setDeleting] = useState<BookRecord[]>();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const locked = disabled || busy;
  const dragging = dragIds[0];
  const byId = useMemo(() => new Map(books.map(book => [book.id, book])), [books]);
  const selectedIds = useMemo(() => books.filter(book => selected.has(book.id)).map(book => book.id), [books, selected]);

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

  // Drop selections for books that left the shelf (deleted, filtered or moved out).
  useEffect(() => {
    setSelected(current => {
      const next = new Set([...current].filter(id => byId.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [byId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function label(ids: string[]) { return ids.length === 1 ? `“${byId.get(ids[0])?.title ?? "Book"}”` : `${ids.length} books`; }
  function clearDrag() {
    pointer.current = undefined; dropRef.current = undefined; collectionDropRef.current = undefined; dragIdsRef.current = [];
    setDragIds(current => current.length ? [] : current); setDrop(undefined); onDragStateRef.current?.(undefined);
  }
  function focusTrigger() {
    requestAnimationFrame(() => {
      if (triggerRef.current?.isConnected) triggerRef.current.focus();
      else caseRef.current?.querySelector<HTMLButtonElement>(".book-object")?.focus();
    });
  }
  function closeMenu() { setMenu(undefined); focusTrigger(); }
  function openMenu(kind: MenuKind, ids: string[], trigger: HTMLButtonElement, above = false) {
    triggerRef.current = trigger;
    const rect = trigger.getBoundingClientRect();
    const x = Math.max(8, Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8));
    setMenu(above ? { kind, ids, x, bottom: Math.max(8, window.innerHeight - rect.top + 6) } : { kind, ids, x, y: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 340)) });
  }
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    const outside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !triggerRef.current?.contains(event.target as Node)) setMenu(undefined);
    };
    const scroll = (event: Event) => { if (!menuRef.current?.contains(event.target as Node)) setMenu(undefined); };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", scroll);
    document.addEventListener("scroll", scroll, true);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("resize", scroll); document.removeEventListener("scroll", scroll, true); };
  }, [menu?.kind, menu?.ids.join()]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (dragIdsRef.current.length) { clearDrag(); return; }
      if (menu) { closeMenu(); return; }
      if (selecting && !menu && !deleting) exitSelection();
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [selecting, menu, deleting]);

  // ---- Saving changes -------------------------------------------------------
  async function run(action: () => Promise<void>, success: string) {
    setBusy(true); setError("");
    try { await action(); setNotice(success); return true; }
    catch (cause) { setError(cause instanceof Error ? cause.message : "That change could not be saved. Try again."); return false; }
    finally { setBusy(false); }
  }
  function toggleCollection(ids: string[], collection: BookCollection) {
    const all = ids.every(id => collection.bookIds.includes(id));
    return run(() => onUpdateMembership([{ collectionId: collection.id, [all ? "remove" : "add"]: ids }]),
      all ? `Removed ${label(ids)} from ${collection.name}.` : `Added ${label(ids)} to ${collection.name}.`);
  }
  function moveToCollection(ids: string[], collection: BookCollection) {
    if (!activeCollection || activeCollection.id === collection.id) return toggleCollection(ids, collection);
    return run(() => onUpdateMembership([{ collectionId: collection.id, add: ids }, { collectionId: activeCollection.id, remove: ids }]), `Moved ${label(ids)} to ${collection.name}.`);
  }
  function removeFromActive(ids: string[]) {
    if (!activeCollection) return;
    return run(() => onUpdateMembership([{ collectionId: activeCollection.id, remove: ids }]), `Removed ${label(ids)} from ${activeCollection.name}.`);
  }
  // Dropping onto a collection adds the books; dragged out of a collection, it moves them.
  function dropOnCollection(ids: string[], collectionId: string) {
    const collection = collections.find(item => item.id === collectionId);
    if (!collection) return;
    if (activeCollection && activeCollection.id !== collection.id) return moveToCollection(ids, collection);
    if (ids.every(id => collection.bookIds.includes(id))) { setNotice(`${label(ids)} ${ids.length === 1 ? "is" : "are"} already in ${collection.name}.`); return; }
    return run(() => onUpdateMembership([{ collectionId: collection.id, add: ids }]), `Added ${label(ids)} to ${collection.name}.`);
  }

  // ---- Dragging -------------------------------------------------------------
  function beginDrag(id: string) {
    const ids = selected.has(id) && selectedIds.length > 1 ? selectedIds : [id];
    dragIdsRef.current = ids; setDragIds(ids); setMenu(undefined);
  }
  /** Updates drop targets for a point; returns whether something there accepts the drop. */
  function track(x: number, y: number) {
    const element = document.elementFromPoint(x, y);
    const over = element?.closest<HTMLElement>("[data-collection-drop]")?.dataset.collectionDrop;
    const zone: BookDragState["zone"] = over || element?.closest("[data-book-drop-zone=sidebar]") ? "sidebar" : element?.closest("[data-book-drop-zone=edge]") ? "edge" : "shelf";
    const collectionId = over && over !== activeCollection?.id ? over : undefined;
    collectionDropRef.current = collectionId;
    onDragStateRef.current?.({ zone, collectionId });
    // Several selected books can be filed together but are not reordered as a block.
    const position = zone === "shelf" && dragIdsRef.current.length === 1 ? element?.closest<HTMLElement>("[data-shelf-id]") : null;
    if (!position || !caseRef.current?.contains(position)) { dropRef.current = undefined; setDrop(undefined); return Boolean(collectionId); }
    const bounds = position.getBoundingClientRect();
    const target = { id: position.dataset.shelfId!, after: x > bounds.left + bounds.width / 2 };
    dropRef.current = target; setDrop(current => current?.id === target.id && current.after === target.after ? current : target);
    return true;
  }
  function finishDrag() {
    const ids = dragIdsRef.current, collectionId = collectionDropRef.current, target = dropRef.current;
    clearDrag();
    if (!ids.length || locked) return;
    if (collectionId) void dropOnCollection(ids, collectionId);
    else if (target && ids.length === 1) void move(ids[0], target);
  }
  // Native drags (from a cover) are tracked at the document so the sidebar can take the drop.
  useEffect(() => {
    if (!dragIds.length || pointer.current) return;
    const over = (event: DragEvent) => {
      if (!track(event.clientX, event.clientY)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    };
    const dropped = (event: DragEvent) => { event.preventDefault(); finishDrag(); };
    document.addEventListener("dragover", over);
    document.addEventListener("drop", dropped);
    return () => { document.removeEventListener("dragover", over); document.removeEventListener("drop", dropped); };
  }, [dragIds]);
  useEffect(() => {
    if (!dragging || !pointer.current?.started) return;
    let frame = 0;
    const scroll = () => {
      const drag = pointer.current, container = caseRef.current?.closest<HTMLElement>(".library-main");
      if (!drag?.started || !container) return;
      const bounds = container.getBoundingClientRect();
      const speed = drag.y < bounds.top + 48 ? -10 : drag.y > bounds.bottom - 48 ? 10 : 0;
      if (speed) { container.scrollTop += speed; track(drag.x, drag.y); }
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

  // ---- Selection ------------------------------------------------------------
  function exitSelection() { setSelecting(false); setSelected(new Set()); anchorRef.current = undefined; }
  function toggleSelected(id: string) {
    setSelected(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
    anchorRef.current = id; setSelecting(true);
  }
  function selectRange(id: string) {
    const from = books.findIndex(book => book.id === anchorRef.current), to = books.findIndex(book => book.id === id);
    if (from < 0 || to < 0) { toggleSelected(id); return; }
    const [start, end] = from < to ? [from, to] : [to, from];
    setSelected(current => new Set([...current, ...books.slice(start, end + 1).map(book => book.id)]));
    setSelecting(true);
  }
  function activate(book: BookRecord, event: React.MouseEvent) {
    if (dragging) return;
    if (event.shiftKey && anchorRef.current) { event.preventDefault(); selectRange(book.id); }
    else if (selecting || hasShortcutModifier(event)) toggleSelected(book.id);
    else onOpen(book);
  }
  const allSelected = books.length > 0 && selectedIds.length === books.length;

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
  const otherCollections = collections.filter(collection => collection.id !== activeCollection?.id);
  const help = selecting ? "Click books to select them. Shift-click selects a range. Drag a selected book to the left edge to file them all in a collection."
    : `Drag books to reorder, or to the left edge to drop them into a collection. Use ⋯ for book actions, or ${modifierLabel}-click to select several.`;

  return <div className={`shelf-room ${selecting ? "is-selecting" : ""}`}>
    <div className="shelf-toolbar">
      <p className="shelf-help">{help}</p>
      {!selecting && <Button variant="ghost" size="small" disabled={locked || !books.length} onClick={() => setSelecting(true)}>Select</Button>}
    </div>
    <span className="visually-hidden" id="shelf-drag-help">Drag to move this book, or use the left and right arrow keys.</span>
    <span className="visually-hidden" role="status">{announcement}</span>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="bookcase" ref={caseRef} aria-busy={busy}><div className="bookcase-crown" /><div className="bookcase-body">{rows.map((row, rowIndex) => <div className="bookcase-row" key={rowIndex}><div className="shelf-books">{row.map((entry, bookIndex) => {
      const isSelected = selected.has(entry.book.id);
      return <div
        className={`shelf-position ${dragIds.includes(entry.book.id) ? "is-dragging" : ""} ${isSelected ? "is-selected" : ""} ${drop?.id === entry.book.id && dragging !== entry.book.id ? (drop.after ? "drop-after" : "drop-before") : ""}`}
        key={entry.book.id} data-shelf-id={entry.book.id} style={{ "--slot-width": `${slotWidth}px` } as React.CSSProperties}
      >{entry.section && <span className="shelf-section-tag" style={{ "--section-color": entry.section.color } as React.CSSProperties}><i />{entry.section.name}</span>}
        <ShelfBook book={entry.book} disabled={locked} selecting={selecting} selected={isSelected} onActivate={event => activate(entry.book, event)} onDragStart={event => {
          if (locked) { event.preventDefault(); return; }
          beginDrag(entry.book.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", entry.book.id);
        }} onDragEnd={clearDrag} />
        <div className="shelf-book-actions">
          <button className="shelf-drag-handle" disabled={locked} aria-label={`Move ${entry.book.title}`} aria-describedby="shelf-drag-help" title="Drag to reorder or onto a collection; arrow keys move left or right"
            onKeyDown={event => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); moveBy(entry.book.id, event.key === "ArrowLeft" ? -1 : 1); } }}
            onPointerDown={event => { if (event.button !== 0 || locked) return; setMenu(undefined); pointer.current = { id: entry.book.id, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, started: false }; event.currentTarget.setPointerCapture(event.pointerId); }}
            onPointerMove={event => { const drag = pointer.current; if (!drag || drag.id !== entry.book.id) return; drag.x = event.clientX; drag.y = event.clientY; if (!drag.started && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= 6) { drag.started = true; beginDrag(drag.id); } if (drag.started) track(drag.x, drag.y); }}
            onPointerUp={event => { const drag = pointer.current; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); if (drag?.started) finishDrag(); else clearDrag(); }}
            onPointerCancel={clearDrag} onLostPointerCapture={() => { if (pointer.current) clearDrag(); }}
          ><DotsSixVerticalIcon size={16} aria-hidden="true" /></button>
          <button disabled={locked} aria-label={`Actions for ${entry.book.title}`} title="Book actions" aria-haspopup="menu" aria-expanded={menu?.kind === "book" && menu.ids[0] === entry.book.id} onClick={event => {
            if (menu?.ids.length === 1 && menu.ids[0] === entry.book.id && triggerRef.current === event.currentTarget) { closeMenu(); return; }
            openMenu("book", [entry.book.id], event.currentTarget);
          }}><DotsThreeIcon size={19} weight="bold" aria-hidden="true" /></button>
        </div>
        {bookIndex < row.length - 1 && <span className="book-marker" aria-hidden="true"><b>{String(entry.index + 1).padStart(2, "0")}</b></span>}
      </div>;
    })}<span className="bookend" aria-hidden="true" /></div><div className="shelf-board" /></div>)}</div><div className="bookcase-base" /></div>

    {selecting && <div className="shelf-selection-bar" role="toolbar" aria-label="Selected books">
      <strong aria-live="polite">{selectedIds.length ? `${selectedIds.length} selected` : "No books selected"}</strong>
      <Button variant="ghost" size="small" onClick={() => setSelected(allSelected ? new Set() : new Set(books.map(book => book.id)))}>{allSelected ? "Clear selection" : "Select all"}</Button>
      <span className="shelf-selection-actions">
        <Button size="small" disabled={!selectedIds.length || locked} aria-haspopup="menu" aria-expanded={menu?.kind === "add" && menu.bottom != null} onClick={event => openMenu("add", selectedIds, event.currentTarget, true)}>Add to collection</Button>
        {activeCollection && <Button size="small" disabled={!selectedIds.length || locked || !otherCollections.length} aria-haspopup="menu" aria-expanded={menu?.kind === "move" && menu.bottom != null} onClick={event => openMenu("move", selectedIds, event.currentTarget, true)}>Move to…</Button>}
        {activeCollection && <Button size="small" disabled={!selectedIds.length || locked} onClick={() => void removeFromActive(selectedIds)}>Remove from collection</Button>}
        <Button variant="danger" size="small" disabled={!selectedIds.length || locked} onClick={event => { triggerRef.current = event.currentTarget; setDeleting(selectedIds.map(id => byId.get(id)!)); }}>Delete…</Button>
      </span>
      <Button variant="ghost" size="small" onClick={exitSelection}>Done</Button>
    </div>}
    {notice && <div className="shelf-notice" role="status">{notice}</div>}

    {menu && <div className="shelf-action-menu" ref={menuRef} role="menu" aria-label={menu.kind === "book" ? `Actions for ${byId.get(menu.ids[0])?.title}` : menu.kind === "add" ? `Add ${label(menu.ids)} to a collection` : `Move ${label(menu.ids)} to a collection`}
      style={{ left: menu.x, top: menu.y, bottom: menu.bottom, width: MENU_WIDTH }} onKeyDown={event => {
        if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); event.stopPropagation(); closeMenu(); }
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
          event.preventDefault(); const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
          const index = items.indexOf(document.activeElement as HTMLButtonElement);
          items[event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length]?.focus();
        }
      }}>
      {menu.kind === "book" ? (() => {
        const book = byId.get(menu.ids[0]);
        if (!book) return null;
        return <>
          <strong>{book.title}</strong>
          <button role="menuitem" onClick={() => { onOpen(book); setMenu(undefined); }}>Open book</button>
          <button role="menuitem" disabled={books[0]?.id === book.id} onClick={() => { moveBy(book.id, -1); closeMenu(); }}>Move earlier</button>
          <button role="menuitem" disabled={books[books.length - 1]?.id === book.id} onClick={() => { moveBy(book.id, 1); closeMenu(); }}>Move later</button>
          <hr />
          <button role="menuitem" aria-haspopup="menu" onClick={() => setMenu({ ...menu, kind: "add" })}>Add to collection…</button>
          {activeCollection && <button role="menuitem" aria-haspopup="menu" disabled={!otherCollections.length} onClick={() => setMenu({ ...menu, kind: "move" })}>Move to collection…</button>}
          {activeCollection && <button role="menuitem" onClick={() => { void removeFromActive([book.id]); closeMenu(); }}>Remove from {activeCollection.name}</button>}
          <button role="menuitem" onClick={() => { toggleSelected(book.id); closeMenu(); }}>{selected.has(book.id) ? "Deselect" : "Select"}</button>
          <hr />
          <button role="menuitem" className="shelf-delete-action" onClick={() => { setDeleting([book]); setMenu(undefined); }}>Delete book…</button>
        </>;
      })() : <>
        <strong>{menu.kind === "add" ? `Add ${label(menu.ids)} to` : `Move ${label(menu.ids)} to`}</strong>
        {(menu.kind === "add" ? collections : otherCollections).map(collection => {
          const count = menu.ids.filter(id => collection.bookIds.includes(id)).length;
          const state = count === 0 ? false : count === menu.ids.length ? true : "mixed" as const;
          return menu.kind === "add"
            ? <button key={collection.id} role="menuitemcheckbox" aria-checked={state} aria-disabled={locked || undefined} onClick={() => { if (!locked) void toggleCollection(menu.ids, collection); }}><span><i style={{ background: collection.color }} />{collection.name}</span><b>{state === true ? <CheckIcon size={11} weight="bold" aria-hidden="true" /> : state === "mixed" ? "–" : null}</b></button>
            : <button key={collection.id} role="menuitem" aria-disabled={locked || undefined} onClick={() => { if (locked) return; void moveToCollection(menu.ids, collection); closeMenu(); }}><span><i style={{ background: collection.color }} />{collection.name}</span></button>;
        })}
        {!(menu.kind === "add" ? collections : otherCollections).length && <p>{menu.kind === "add" ? "Create a collection from the sidebar first." : "There are no other collections yet."}</p>}
      </>}
    </div>}
    {deleting && <DeleteBooksDialog books={deleting} onClose={() => { setDeleting(undefined); focusTrigger(); }} onDelete={async ids => { await onDelete(ids); if (ids.length > 1) exitSelection(); }} />}
  </div>;
}

function ShelfBook({ book, disabled, selecting, selected, onActivate, onDragStart, onDragEnd }: { book: BookRecord; disabled: boolean; selecting: boolean; selected: boolean; onActivate: (event: React.MouseEvent) => void; onDragStart: React.DragEventHandler; onDragEnd: React.DragEventHandler }) {
  const coverUrl = useObjectUrl(book.cover, book.coverType);
  const depth = Math.round(7 + Math.min(13, Math.log2(Math.max(book.fileSize, 1) / 100_000 + 1) * 2.2));
  const characterSum = [...book.title].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const height = 172 + characterSum % 25, width = 110 + characterSum % 17, lean = (characterSum % 7 - 3) * 0.42;
  return <article className="shelf-book" style={{ "--book-depth": `${depth}px`, "--book-accent": book.accent, "--book-height": `${height}px`, "--book-width": `${width}px`, "--book-lean": `${lean}deg` } as React.CSSProperties}>
    <button className="book-object" draggable={!disabled} onDragStart={onDragStart} onDragEnd={onDragEnd} onClick={onActivate}
      aria-label={selecting ? `Select ${book.title}` : `Open ${book.title}`} aria-pressed={selecting ? selected : undefined} title={book.title}>
      <span className="book-pages" /><span className="book-cover">{coverUrl ? <img src={coverUrl} alt="" draggable={false} /> : <><small>{book.author}</small><strong>{book.title}</strong></>}</span>
    </button>
    {(selecting || selected) && <span className={`shelf-select-mark ${selected ? "checked" : ""}`} aria-hidden="true">{selected && <CheckIcon size={12} weight="bold" />}</span>}
    {book.progress > 0 && <div className="book-progress"><i style={{ width: `${Math.round(book.progress * 100)}%` }} /></div>}
  </article>;
}

function DeleteBooksDialog({ books, onClose, onDelete }: { books: BookRecord[]; onClose: () => void; onDelete: (ids: string[]) => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { ref.current?.showModal(); }, []);
  const single = books.length === 1;
  async function confirm() {
    setBusy(true); setError("");
    try { await onDelete(books.map(book => book.id)); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : single ? "The book could not be deleted. Try again." : "The books could not be deleted. Try again."); setBusy(false); }
  }
  const shown = books.slice(0, 5);
  return <dialog ref={ref} className="shelf-delete-dialog" aria-labelledby="delete-book-title" aria-describedby="delete-book-description" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2 id="delete-book-title">{single ? `Delete “${books[0].title}”?` : `Delete ${books.length} books?`}</h2>
    {!single && <ul className="shelf-delete-list">{shown.map(book => <li key={book.id}>{book.title}</li>)}{books.length > shown.length && <li className="shelf-delete-more">and {books.length - shown.length} more</li>}</ul>}
    <p id="delete-book-description">{single
      ? "This removes the book from your library and collections, along with its reading progress, notes, review and reading plans. Your original file stays on your computer."
      : "This removes these books from your library and collections, along with their reading progress, notes, reviews and reading plans. Your original files stay on your computer."}</p>
    {error && <p role="alert">{error}</p>}
    <footer><Button autoFocus disabled={busy} onClick={onClose}>Cancel</Button><Button variant="danger" disabled={busy} onClick={() => void confirm()}>{busy ? "Deleting…" : single ? "Delete book" : `Delete ${books.length} books`}</Button></footer>
  </dialog>;
}
