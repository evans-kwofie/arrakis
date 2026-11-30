import { BooksIcon } from "@phosphor-icons/react/dist/icons/Books";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/icons/BookOpenText";
import { HighlighterIcon } from "@phosphor-icons/react/dist/icons/Highlighter";
import { CalendarBlankIcon } from "@phosphor-icons/react/dist/icons/CalendarBlank";
import { GearSixIcon } from "@phosphor-icons/react/dist/icons/GearSix";
import { SidebarSimpleIcon } from "@phosphor-icons/react/dist/icons/SidebarSimple";
import { BookCollection } from "../types/book";
import { CollectionCreator, NewCollection } from "./CollectionCreator";
import type { LibraryView } from "./Library";
import "./LibrarySidebar.css";

type Props = {
  open: boolean;
  pinned: boolean;
  view: LibraryView;
  booksCount: number;
  readingCount: number;
  collections: BookCollection[];
  creatorOpen: boolean;
  onCreatorOpenChange: (open: boolean) => void;
  onCreateCollection: (input: NewCollection) => Promise<BookCollection>;
  onCreated: (collection: BookCollection) => void;
  onView: (view: LibraryView) => void;
  onTogglePinned: () => void;
  onHoverChange: (hovered: boolean) => void;
};

export function LibrarySidebar({ open, pinned, view, booksCount, readingCount, collections, creatorOpen, onCreatorOpenChange, onCreateCollection, onCreated, onView, onTogglePinned, onHoverChange }: Props) {
  const activeCollectionId = view.startsWith("collection:") ? view.slice(11) : undefined;
  return <>
    <div className={`sidebar-edge-trigger ${open ? "open" : ""}`} onPointerEnter={() => onHoverChange(true)} onPointerLeave={() => onHoverChange(false)} aria-hidden="true"><i /></div>
    <aside className={`library-nav ${open ? "open" : ""}`} aria-label="Library navigation" aria-hidden={!open} inert={!open ? true : undefined} onPointerEnter={() => onHoverChange(true)} onPointerLeave={() => onHoverChange(false)}>
      <header><div><small>NAVIGATION</small><strong>Arrakis</strong></div><button className="sidebar-collapse" onClick={(event) => { event.currentTarget.blur(); onTogglePinned(); }} aria-label={pinned ? "Collapse navigation" : "Keep navigation open"} title={pinned ? "Collapse navigation" : "Keep navigation open"}><SidebarSimpleIcon size={18} weight={pinned ? "fill" : "light"} /></button></header>
      <nav className="primary-nav"><NavButton selected={view === "library"} label="Library" count={booksCount} icon={<BooksIcon size={17} weight={view === "library" ? "duotone" : "light"} />} onClick={() => onView("library")} /><NavButton selected={view === "reading"} label="Reading now" count={readingCount} icon={<BookOpenTextIcon size={17} weight={view === "reading" ? "duotone" : "light"} />} onClick={() => onView("reading")} /><NavButton selected={view === "highlights"} label="Highlights" icon={<HighlighterIcon size={17} weight={view === "highlights" ? "duotone" : "light"} />} onClick={() => onView("highlights")} /><NavButton selected={view === "calendar"} label="Calendar" icon={<CalendarBlankIcon size={17} weight={view === "calendar" ? "duotone" : "light"} />} onClick={() => onView("calendar")} /></nav>
      <div className="nav-rule" />
      <section className="nav-section">
        <CollectionCreator open={creatorOpen} onOpenChange={onCreatorOpenChange} onCreate={onCreateCollection} onCreated={onCreated} />
        {collections.map((collection) => <button key={collection.id} className={activeCollectionId === collection.id ? "selected" : ""} onClick={() => onView(`collection:${collection.id}`)}><span className="collection-nav-name"><i style={{ background: collection.color }} />{collection.name}</span><b>{collection.bookIds.length}</b></button>)}
      </section>
      <div className="local-note"><span>Local library</span><small>Nothing leaves this device.</small></div>
      <button className={`settings-nav-button ${view === "settings" ? "selected" : ""}`} onClick={() => onView("settings")}><span className="nav-item-label"><i className="nav-glyph"><GearSixIcon size={17} weight={view === "settings" ? "duotone" : "light"} /></i><span>Settings</span></span></button>
    </aside>
  </>;
}

function NavButton({ selected, label, count, icon, onClick }: { selected: boolean; label: string; count?: number; icon: React.ReactNode; onClick: () => void }) {
  return <button className={selected ? "selected" : ""} onClick={onClick}><span className="nav-item-label"><i className="nav-glyph">{icon}</i><span>{label}</span></span>{count != null && <b>{count}</b>}</button>;
}
