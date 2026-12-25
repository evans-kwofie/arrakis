import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/icons/MagnifyingGlass";
import { SidebarSimpleIcon } from "@phosphor-icons/react/dist/icons/SidebarSimple";
import { BookCollection, BookRecord } from "../types/book";
import type { NewCollection } from "./CollectionCreator";
import { CurrentlyReading } from "./CurrentlyReading";
import { EmptyCollection, EmptyLibrary, LibraryLoading } from "./EmptyStates";
import { BookDragState, Shelf } from "./Shelf";
import type { MembershipChange } from "../data/library";
import { HighlightsPage } from "./HighlightsPage";
import { ReadingCalendar } from "./ReadingCalendar";
import { SettingsPage } from "./SettingsPage";
import { useAppTheme } from "../theme/useAppTheme";
import { activeFilterCount, EMPTY_LIBRARY_FILTERS, LibraryFilters, LibraryFilterState, matchesLibraryFilters } from "./LibraryFilters";
import { Button } from "../ui/Button";
import { LibrarySidebar } from "./LibrarySidebar";
import { CHECK_FOR_UPDATES_EVENT } from "../updater/AppUpdater";
import { WordsPage } from "./WordsPage";

type Props = {
  books: BookRecord[];
  collections: BookCollection[];
  loading: boolean;
  importing: boolean;
  error?: string;
  importNotice?: string;
  onDismissImportNotice?: () => void;
  fileInput: React.RefObject<HTMLInputElement | null>;
  onFiles: (event: ChangeEvent<HTMLInputElement>) => void;
  onImport: (collectionId?: string) => void;
  onOpen: (book: BookRecord, location?: string) => void;
  onWriting: () => void;
  onCreateCollection: (input: NewCollection) => Promise<BookCollection>;
  onDeleteCollection: (id: string) => Promise<void>;
  onDeleteBooks: (ids: string[]) => Promise<void>;
  onUpdateMembership: (changes: MembershipChange[]) => Promise<void>;
  onReorderBooks: (ids: string[]) => Promise<void>;
};

export type LibraryView = "library" | "reading" | "highlights" | "words" | "calendar" | "settings" | `collection:${string}`;

export function Library({ books, collections, loading, importing, error, importNotice, onDismissImportNotice, fileInput, onFiles, onImport, onOpen, onWriting, onCreateCollection, onDeleteCollection, onDeleteBooks, onUpdateMembership, onReorderBooks }: Props) {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<LibraryFilterState>(EMPTY_LIBRARY_FILTERS);
  const [view, setView] = useState<LibraryView>("library");
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [deletingCollection, setDeletingCollection] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  // While a book is dragged, the sidebar opens at the left edge so its collections can take the drop.
  const [dragOpen, setDragOpen] = useState(false);
  const [dropCollectionId, setDropCollectionId] = useState<string>();
  const sidebarHoverTimer = useRef<number | undefined>(undefined);
  const { preference, resolved, setPreference } = useAppTheme();
  const reading = books
    .filter((book) => !book.finishedAt && book.progress > 0 && book.progress < 1)
    .sort((a, b) => (b.lastReadAt ?? b.importedAt) - (a.lastReadAt ?? a.importedAt));
  const activeCollection = view.startsWith("collection:") ? collections.find((collection) => collection.id === view.slice(11)) : undefined;
  const scopedBooks = view === "reading" ? books.filter(book => reading.some(item => item.id === book.id)) : activeCollection ? books.filter((book) => activeCollection.bookIds.includes(book.id)) : books;
  const filtered = useMemo(() => {
    if (activeCollection) return scopedBooks;
    const needle = query.trim().toLocaleLowerCase();
    return scopedBooks.filter((book) => (!needle || `${book.title} ${book.author} ${book.publisher ?? ""} ${(book.subjects ?? []).join(" ")}`.toLocaleLowerCase().includes(needle)) && matchesLibraryFilters(book, filters));
  }, [activeCollection, scopedBooks, query, filters]);
  const sidebarOpen = sidebarPinned || sidebarHovered || creatorOpen || dragOpen;

  useEffect(() => () => window.clearTimeout(sidebarHoverTimer.current), []);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && sidebarOpen && !creatorOpen) { setSidebarPinned(false); setSidebarHovered(false); }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [creatorOpen, sidebarOpen]);

  function setSidebarHover(hovered: boolean) {
    window.clearTimeout(sidebarHoverTimer.current);
    sidebarHoverTimer.current = window.setTimeout(() => {
      setSidebarHovered(hovered);
      if (!hovered) setSidebarPinned(false);
    }, hovered ? 90 : 130);
  }

  function handleBookDrag(state?: BookDragState) {
    setDropCollectionId(state?.collectionId);
    if (!state) setDragOpen(false);
    else if (state.zone === "edge") setDragOpen(true);
    else if (state.zone === "shelf") setDragOpen(false);
  }

  async function removeActiveCollection() {
    if (!activeCollection) return;
    await onDeleteCollection(activeCollection.id);
    setDeletingCollection(false);
    setView("library");
  }

  const title = activeCollection?.name ?? (view === "reading" ? "Reading now" : view === "highlights" ? "Highlights" : view === "words" ? "Words" : view === "calendar" ? "Reading calendar" : view === "settings" ? "Settings" : "Library");
  const eyebrow = activeCollection ? "COLLECTION" : view === "reading" ? "IN PROGRESS" : view === "highlights" ? "YOUR MARGINALIA" : view === "words" ? "YOUR VOCABULARY" : view === "calendar" ? "YOUR READING RHYTHM" : view === "settings" ? "MAKE IT YOURS" : "YOUR BOOKS";

  return <main className="library-app">
    <input ref={fileInput} className="visually-hidden" type="file" accept=".epub,.mobi,.azw,.azw3,.pdf,application/epub+zip,application/x-mobipocket-ebook,application/pdf" multiple onChange={onFiles} />
    <header className="app-titlebar"><span className="titlebar-start"><span className="wordmark">Arrakis</span><button className="sidebar-toggle" onClick={() => { window.clearTimeout(sidebarHoverTimer.current); setSidebarPinned((pinned) => !pinned); setSidebarHovered(false); }} aria-label={sidebarOpen ? "Collapse navigation" : "Expand navigation"} aria-expanded={sidebarOpen}><SidebarSimpleIcon size={18} weight={sidebarOpen ? "fill" : "light"} /></button></span><span className="titlebar-label">{title}</span><Button variant="ghost" size="small" className="titlebar-button" onClick={() => window.dispatchEvent(new Event(CHECK_FOR_UPDATES_EVENT))}>Check for updates</Button></header>
    <LibrarySidebar open={sidebarOpen} view={view} booksCount={books.length} readingCount={reading.length} collections={collections} dropTargetId={dropCollectionId} creatorOpen={creatorOpen} onCreatorOpenChange={setCreatorOpen} onCreateCollection={onCreateCollection} onCreated={(collection) => setView(`collection:${collection.id}`)} onView={(next) => { setView(next); setDeletingCollection(false); }} onWriting={onWriting} onHoverChange={setSidebarHover} />
    <section className="library-main">
      <header className="library-heading" style={{ "--collection-color": activeCollection?.color } as React.CSSProperties}><div className="library-heading-copy"><small>{activeCollection && <i />}{eyebrow}</small><h1>{title}</h1>{activeCollection?.description && <p>{activeCollection.description}</p>}</div>{view !== "highlights" && view !== "words" && view !== "calendar" && view !== "settings" && <div className="library-actions">{activeCollection && (deletingCollection ? <div className="delete-collection-confirm"><span>Delete collection?</span><Button variant="ghost" size="small" onClick={() => setDeletingCollection(false)}>Cancel</Button><Button variant="danger" size="small" onClick={removeActiveCollection}>Delete</Button></div> : <Button variant="ghost" size="small" onClick={() => setDeletingCollection(true)}>Delete collection</Button>)}{!activeCollection && <><label className="search-field"><MagnifyingGlassIcon size={17} aria-hidden="true" /><input placeholder="Search your library" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search library" /></label><LibraryFilters books={books} value={filters} onChange={setFilters} /></>}<Button variant="primary" onClick={() => onImport(activeCollection?.id)} disabled={importing}>{importing ? "Importing…" : activeCollection ? "Import into collection" : "Import book"}</Button></div>}</header>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {importNotice && <div className="import-notice"><span role="status">{importNotice}</span><Button variant="ghost" size="small" onClick={onDismissImportNotice} aria-label="Dismiss import message">Dismiss</Button></div>}
      {!loading && view === "library" && !query.trim() && reading.length > 0 && <CurrentlyReading books={reading.slice(0, 3)} onOpen={onOpen} />}
      {view === "highlights" ? <HighlightsPage books={books} onOpen={(book, location) => onOpen(book, location)} /> : view === "words" ? <WordsPage books={books} onOpen={onOpen} /> : view === "calendar" ? <ReadingCalendar books={books} onOpen={onOpen} /> : view === "settings" ? <SettingsPage preference={preference} resolved={resolved} onChange={setPreference} /> : loading ? <LibraryLoading /> : filtered.length ? <Shelf key={view} books={filtered} collections={collections} activeCollection={activeCollection} onOpen={onOpen} onDelete={onDeleteBooks} onReorder={onReorderBooks} onUpdateMembership={onUpdateMembership} onDragState={handleBookDrag} disabled={importing} /> : scopedBooks.length ? <div className="empty-search"><h2>No books found</h2><p>{activeFilterCount(filters) ? "Clear a filter or broaden your search." : "Try another title or author."}</p></div> : activeCollection ? <EmptyCollection onImport={() => onImport(activeCollection.id)} /> : view === "reading" ? <div className="empty-search"><h2>Nothing in progress</h2><p>Open a book and it will wait for you here.</p></div> : <EmptyLibrary onImport={() => onImport()} />}
    </section>
  </main>;
}
