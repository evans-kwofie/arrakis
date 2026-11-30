import { useEffect, useMemo, useRef, useState } from "react";
import { FunnelSimpleIcon } from "@phosphor-icons/react/dist/icons/FunnelSimple";
import { BookRecord } from "../types/book";
import { Button } from "../ui/Button";
import "./LibraryFilters.css";

export type ReadingStatus = "Unread" | "Reading" | "Finished";
export type LibraryFilterState = { authors: string[]; publishers: string[]; subjects: string[]; languages: string[]; formats: string[]; years: number[]; statuses: ReadingStatus[] };
export const EMPTY_LIBRARY_FILTERS: LibraryFilterState = { authors: [], publishers: [], subjects: [], languages: [], formats: [], years: [], statuses: [] };

export function activeFilterCount(filters: LibraryFilterState) {
  return Object.values(filters).reduce((total, values) => total + values.length, 0);
}

export function matchesLibraryFilters(book: BookRecord, filters: LibraryFilterState) {
  const match = <T,>(selected: T[], values: T[]) => !selected.length || selected.some((value) => values.includes(value));
  const status: ReadingStatus = book.progress <= 0 ? "Unread" : book.progress >= .995 ? "Finished" : "Reading";
  return match(filters.authors, metadataValues(book.authors?.length ? book.authors : [book.author]))
    && match(filters.publishers, book.publisher ? [book.publisher] : [])
    && match(filters.subjects, metadataValues(book.subjects ?? []))
    && match(filters.languages, metadataValues(book.languages ?? []))
    && match(filters.formats, [book.format])
    && match(filters.years, book.publishedYear ? [book.publishedYear] : [])
    && match(filters.statuses, [status]);
}

type Props = { books: BookRecord[]; value: LibraryFilterState; onChange: (value: LibraryFilterState) => void };

export function LibraryFilters({ books, value, onChange }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(value);
  const facets = useMemo(() => ({
    authors: countValues(books.flatMap((book) => metadataValues(book.authors?.length ? book.authors : [book.author]))),
    publishers: countValues(books.flatMap((book) => book.publisher ? [book.publisher] : [])),
    subjects: countValues(books.flatMap((book) => metadataValues(book.subjects ?? []))),
    languages: countValues(books.flatMap((book) => metadataValues(book.languages ?? []))),
    formats: countValues(books.map((book) => book.format)),
    years: countValues(books.flatMap((book) => book.publishedYear ? [book.publishedYear] : [])).sort((a, b) => Number(b.value) - Number(a.value)),
    statuses: (["Unread", "Reading", "Finished"] as ReadingStatus[]).map((status) => ({ value: status, count: books.filter((book) => (book.progress <= 0 ? "Unread" : book.progress >= .995 ? "Finished" : "Reading") === status).length })).filter((item) => item.count),
  }), [books]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", close); window.removeEventListener("keydown", escape); };
  }, [open]);

  function toggle<K extends keyof LibraryFilterState>(key: K, item: LibraryFilterState[K][number]) {
    const current = value[key] as Array<LibraryFilterState[K][number]>;
    const next = current.includes(item) ? current.filter((value) => value !== item) : [...current, item];
    onChange({ ...value, [key]: next });
  }

  return <div className="library-filter-control" ref={root}>
    <Button variant="secondary" className={`library-filter-trigger ${count ? "active" : ""}`} onClick={() => setOpen((value) => !value)} aria-expanded={open}><FunnelSimpleIcon size={14} weight="light" /> Filter{count > 0 && <b>{count}</b>}</Button>
    {open && <div className="library-filter-popover" role="dialog" aria-label="Filter library"><header><div><small>REFINE LIBRARY</small><strong>Filter books</strong></div>{count > 0 && <Button variant="ghost" size="small" onClick={() => onChange(EMPTY_LIBRARY_FILTERS)}>Clear all</Button>}</header><div className="library-filter-sections">
      <FilterSection title="Reading status" items={facets.statuses} selected={value.statuses} onToggle={(item) => toggle("statuses", item as ReadingStatus)} />
      <FilterSection title="Authors" items={facets.authors} selected={value.authors} onToggle={(item) => toggle("authors", String(item))} empty="No author metadata" />
      <FilterSection title="Genres & subjects" items={facets.subjects} selected={value.subjects} onToggle={(item) => toggle("subjects", String(item))} empty="No subject metadata" />
      <FilterSection title="Publishers" items={facets.publishers} selected={value.publishers} onToggle={(item) => toggle("publishers", String(item))} empty="No publisher metadata" />
      <FilterSection title="Language" items={facets.languages} selected={value.languages} onToggle={(item) => toggle("languages", String(item))} empty="No language metadata" />
      <FilterSection title="Format" items={facets.formats} selected={value.formats} onToggle={(item) => toggle("formats", String(item))} />
      <FilterSection title="Published" items={facets.years} selected={value.years} onToggle={(item) => toggle("years", Number(item))} empty="No publication dates" />
    </div><footer><span>{count ? `${count} active ${count === 1 ? "filter" : "filters"}` : "Showing your entire library"}</span><Button variant="primary" size="small" onClick={() => setOpen(false)}>Done</Button></footer></div>}
  </div>;
}

function countValues<T extends string | number>(values: T[]) {
  const counts = new Map<T, number>();
  values.filter((value) => value !== "" && value != null).forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
  return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => String(a.value).localeCompare(String(b.value)));
}

function metadataValues(values: string[]) {
  const seen = new Set<string>();
  return values.flatMap((value) => value.split(/[;\n]+/))
    .map((value) => value.trim().replace(/^[,;]+|[,;]+$/g, ""))
    .filter((value) => {
      const key = value.toLocaleLowerCase();
      if (!value || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function FilterSection<T extends string | number>({ title, items, selected, onToggle, empty }: { title: string; items: Array<{ value: T; count: number }>; selected: T[]; onToggle: (value: T) => void; empty?: string }) {
  return <section><small>{title}</small>{items.length ? <div>{items.map((item) => <button key={item.value} className={selected.includes(item.value) ? "selected" : ""} onClick={() => onToggle(item.value)} title={String(item.value)}><i>{selected.includes(item.value) ? "✓" : ""}</i><span>{item.value}</span><b>{item.count}</b></button>)}</div> : <p>{empty}</p>}</section>;
}
