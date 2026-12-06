import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "@phosphor-icons/react/dist/icons/X";
import { Button } from "../ui/Button";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/icons/ArrowUpRight";
import { ListBulletsIcon } from "@phosphor-icons/react/dist/icons/ListBullets";
import { WritingProject, WritingSection } from "./types";
import { manuscriptStyle } from "./manuscriptStyle";
import { contentsEntries, isIncludedInContents } from "./tableOfContents";
import "./ManuscriptEditor.css";
import "./ContentsPage.css";

type Props = {
  project: WritingProject;
  section: WritingSection;
  onNavigate: (id: string) => void;
  sections: WritingSection[];
  onSectionChange: (section: WritingSection) => void;
};

export function ContentsPage({ project, section, sections, onNavigate, onSectionChange }: Props) {
  const [choosingEntries, setChoosingEntries] = useState(false);
  const entries = contentsEntries(project.sections);
  return <section className="manuscript-editor-shell contents-page" style={manuscriptStyle(project, section)}>
    <div className="contents-page-toolbar">
      <span><ListBulletsIcon size={16} aria-hidden="true" /> Updates automatically</span>
      <button type="button" onClick={() => setChoosingEntries(true)}>Choose entries</button>
    </div>
    <div className="manuscript-paper">
      <article className="contents-document manuscript-prose" aria-label={section.title || "Contents"}>
        <h2>{section.title || "Contents"}</h2>
        {entries.length ? <nav aria-label="Table of contents"><ol>{entries.map((entry) => <li key={entry.id} className={entry.kind === "part" ? "contents-part" : undefined}>
          <a href={`#section-${entry.id}`} onClick={(event) => { event.preventDefault(); onNavigate(entry.id); }}>
            <span>{entry.title || "Untitled section"}</span><ArrowUpRightIcon size={15} aria-hidden="true" />
          </a>
        </li>)}</ol></nav> : <div className="contents-page-empty">
          <p>Your contents will appear here as you add chapters, poems, and other sections.</p>
          <button type="button" onClick={() => setChoosingEntries(true)}>Choose which sections to include</button>
        </div>}
      </article>
    </div>
    {choosingEntries && <ContentsEntriesPanel sections={sections} onChange={onSectionChange} onClose={() => setChoosingEntries(false)} />}
  </section>;
}

export function ContentsSettings({ sections, onChange }: { sections: WritingSection[]; onChange: (section: WritingSection) => void }) {
  const available = sections.filter((section) => section.kind !== "contents").sort((a, b) => a.order - b.order);
  return <section className="contents-settings">
    <h3>Contents entries</h3>
    <p>Selected sections appear in manuscript order. Titles and links update automatically.</p>
    {available.length ? <div className="contents-entry-choices">{available.map((section) => <label key={section.id}>
      <input type="checkbox" checked={isIncludedInContents(section)} onChange={(event) => onChange({ ...section, includeInContents: event.target.checked, updatedAt: Date.now() })} />
      <span>{section.title || "Untitled section"}<small>{section.kind.replace(/-/g, " ")}</small></span>
    </label>)}</div> : <p>Add a section to start building your contents.</p>}
    <p>Entries open their sections. Page numbers will require a paginated layout.</p>
  </section>;
}


function ContentsEntriesPanel({ sections, onChange, onClose }: { sections: WritingSection[]; onChange: (section: WritingSection) => void; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('input, button')?.focus();
    return () => { if (previousFocus?.isConnected) previousFocus.focus(); };
  }, []);

  return createPortal(<div className="contents-entries-overlay" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <div ref={panel} className="contents-entries-drawer" role="dialog" aria-modal="true" aria-label="Choose contents entries" onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (event.key !== "Tab") return;
      const controls = panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])');
      if (!controls?.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}>
      <header><div><small>TABLE OF CONTENTS</small><h2>Choose entries</h2></div><button type="button" onClick={onClose} aria-label="Close contents entries"><XIcon size={18} /></button></header>
      <div className="contents-entries-body"><ContentsSettings sections={sections} onChange={onChange} /></div>
      <footer><span>Changes save automatically</span><Button variant="primary" onClick={onClose}>Done</Button></footer>
    </div>
  </div>, document.body);
}
