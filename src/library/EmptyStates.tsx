import "./EmptyStates.css";
import { Button } from "../ui/Button";

export function EmptyLibrary({ onImport }: { onImport: () => void }) {
  return <div className="empty-library"><div className="empty-shelf" aria-hidden="true"><i /><i /><i /><i /></div><h2>Your shelf is waiting.</h2><p>Bring in an EPUB, MOBI, or PDF. Your books and reading position stay on this device.</p><Button variant="primary" onClick={onImport}>Choose books</Button></div>;
}

export function EmptyCollection({ onImport }: { onImport: () => void }) {
  return <div className="empty-search empty-collection">
    <div className="empty-collection-emblem" aria-hidden="true"><svg viewBox="0 0 112 112"><path className="emblem-orbit" d="M32 18C19 26 12 40 12 56s7 30 20 38M80 18c13 8 20 22 20 38s-7 30-20 38" /><path className="emblem-books" d="M34 40v38M50 34v44M66 38v40M30 78h42" /><circle cx="56" cy="20" r="4" /></svg></div>
    <h2>This collection is empty</h2><p>Import here and the book will be added automatically, or open a book and use Aa to place it here.</p><Button variant="primary" onClick={onImport}>Import into collection</Button>
  </div>;
}

export function LibraryLoading() {
  return <div className="library-loading"><i /><i /><i /><i /></div>;
}
