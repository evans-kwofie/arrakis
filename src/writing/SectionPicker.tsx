import { WritingSectionKind } from "./types";

type SectionChoice = { kind: WritingSectionKind; title: string; description: string };
type SectionGroup = { label: string; choices: SectionChoice[] };

const groups: SectionGroup[] = [
  { label: "Manuscript", choices: [
    { kind: "section", title: "Section", description: "A neutral division for a custom structure" },
    { kind: "chapter", title: "Chapter", description: "A principal section of the manuscript" },
    { kind: "part", title: "Part", description: "Groups several chapters under a larger division" },
    { kind: "scene", title: "Scene", description: "A smaller narrative unit within a chapter" },
    { kind: "poem", title: "Poem", description: "An individual poem in a collection" },
  ] },
  { label: "Front matter", choices: [
    { kind: "half-title", title: "Half title", description: "The title alone, preceding the full title page" },
    { kind: "title-page", title: "Title page", description: "Title, author and publisher information" },
    { kind: "copyright", title: "Copyright", description: "Rights, edition and publication notices" },
    { kind: "dedication", title: "Dedication", description: "A short personal dedication" },
    { kind: "epigraph", title: "Epigraph", description: "A quotation before the book or a chapter" },
    { kind: "contents", title: "Contents", description: "A linked table of contents that updates with your manuscript" },
    { kind: "foreword", title: "Foreword", description: "Opening remarks, usually by another writer" },
    { kind: "preface", title: "Preface", description: "The author’s account of the book’s origin" },
    { kind: "introduction", title: "Introduction", description: "Introduces the subject or argument" },
  ] },
  { label: "Back matter", choices: [
    { kind: "acknowledgements", title: "Acknowledgements", description: "Recognise the people behind the work" },
    { kind: "appendix", title: "Appendix", description: "Supplementary material" },
    { kind: "notes", title: "Notes", description: "Endnotes and supporting references" },
    { kind: "author-bio", title: "About the author", description: "The author’s biography" },
  ] },
];

export function SectionPicker({ onClose, onSelect }: { onClose: () => void; onSelect: (choice: SectionChoice) => void }) {
  return <div className="section-picker-shell" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="section-picker" role="dialog" aria-modal="true" aria-labelledby="section-picker-title">
      <header><div><small>BOOK STRUCTURE</small><h2 id="section-picker-title">Add a section</h2></div><button onClick={onClose}>×</button></header>
      <div>{groups.map((group) => <section key={group.label}><h3>{group.label}</h3>{group.choices.map((choice) => <button key={choice.kind} onClick={() => onSelect(choice)}><i aria-hidden="true" /><span><strong>{choice.title}</strong><small>{choice.description}</small></span><b>＋</b></button>)}</section>)}</div>
    </section>
  </div>;
}
