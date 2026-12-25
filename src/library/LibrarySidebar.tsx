import { BooksIcon } from "@phosphor-icons/react/dist/icons/Books";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/icons/BookOpenText";
import { HighlighterIcon } from "@phosphor-icons/react/dist/icons/Highlighter";
import { CalendarBlankIcon } from "@phosphor-icons/react/dist/icons/CalendarBlank";
import { GearSixIcon } from "@phosphor-icons/react/dist/icons/GearSix";
import { TextAaIcon } from "@phosphor-icons/react/dist/icons/TextAa";
import { PenNibIcon } from "@phosphor-icons/react/dist/icons/PenNib";
import { BookCollection } from "../types/book";
import { CollectionCreator, NewCollection } from "./CollectionCreator";
import type { LibraryView } from "./Library";
import "./LibrarySidebar.css";

type Props = {
  open: boolean;
  view: LibraryView;
  booksCount: number;
  readingCount: number;
  collections: BookCollection[];
  dropTargetId?: string;
  creatorOpen: boolean;
  onCreatorOpenChange: (open: boolean) => void;
  onCreateCollection: (input: NewCollection) => Promise<BookCollection>;
  onCreated: (collection: BookCollection) => void;
  onView: (view: LibraryView) => void;
  onWriting: () => void;
  onHoverChange: (hovered: boolean) => void;
};

export function LibrarySidebar({ open, view, booksCount, readingCount, collections, dropTargetId, creatorOpen, onCreatorOpenChange, onCreateCollection, onCreated, onView, onWriting, onHoverChange }: Props) {
  const activeCollectionId = view.startsWith("collection:") ? view.slice(11) : undefined;
  return <>
    <div data-book-drop-zone="edge" className={`sidebar-edge-trigger ${open ? "open" : ""}`} onPointerEnter={() => onHoverChange(true)} onPointerLeave={() => onHoverChange(false)} aria-hidden="true"><i /></div>
    <aside data-book-drop-zone="sidebar" className={`library-nav ${open ? "open" : ""}`} aria-label="Library navigation" aria-hidden={!open} inert={!open ? true : undefined} onPointerEnter={() => onHoverChange(true)} onPointerLeave={() => onHoverChange(false)}>
      <header><div><small>NAVIGATION</small><strong>Arrakis</strong></div></header>
      <nav className="primary-nav"><NavButton selected={view === "library"} label="Library" count={booksCount} icon={<BooksIcon size={17} weight={view === "library" ? "duotone" : "light"} />} onClick={() => onView("library")} /><NavButton selected={view === "reading"} label="Reading now" count={readingCount} icon={<BookOpenTextIcon size={17} weight={view === "reading" ? "duotone" : "light"} />} onClick={() => onView("reading")} /><NavButton selected={view === "highlights"} label="Highlights" icon={<HighlighterIcon size={17} weight={view === "highlights" ? "duotone" : "light"} />} onClick={() => onView("highlights")} /><NavButton selected={view === "words"} label="Words" icon={<TextAaIcon size={17} weight={view === "words" ? "duotone" : "light"} />} onClick={() => onView("words")} /><NavButton selected={view === "calendar"} label="Calendar" icon={<CalendarBlankIcon size={17} weight={view === "calendar" ? "duotone" : "light"} />} onClick={() => onView("calendar")} /><NavButton selected={false} label="Writing Desk" icon={<PenNibIcon size={17} weight="light" />} onClick={onWriting} /></nav>
      <div className="nav-rule" />
      <section className="nav-section">
        <CollectionCreator open={creatorOpen} onOpenChange={onCreatorOpenChange} onCreate={onCreateCollection} onCreated={onCreated} />
        {collections.map((collection) => <button key={collection.id} data-collection-drop={collection.id} className={`${activeCollectionId === collection.id ? "selected" : ""} ${dropTargetId === collection.id ? "is-drop-target" : ""}`.trim() || undefined} onClick={() => onView(`collection:${collection.id}`)}><span className="collection-nav-name"><i style={{ background: collection.color }} />{collection.name}</span><b>{collection.bookIds.length}</b></button>)}
      </section>
      <div className="local-note"><span>Local library</span><small>Nothing leaves this device.</small></div>
      <button className={`settings-nav-button ${view === "settings" ? "selected" : ""}`} onClick={() => onView("settings")}><span className="nav-item-label"><i className="nav-glyph"><GearSixIcon size={17} weight={view === "settings" ? "duotone" : "light"} /></i><span>Settings</span></span></button>
    </aside>
  </>;
}

function NavButton({ selected, label, count, icon, onClick }: { selected: boolean; label: string; count?: number; icon: React.ReactNode; onClick: () => void }) {
  return <button className={selected ? "selected" : ""} onClick={onClick}><span className="nav-item-label"><i className="nav-glyph">{icon}</i><span>{label}</span></span>{count != null && <b>{count}</b>}</button>;
}
