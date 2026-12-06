import { DragEvent, useState } from "react";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/icons/ArrowUp";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/icons/ArrowDown";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/icons/DotsSixVertical";
import { WritingSection } from "./types";
import "./WritingContents.css";

type Props = {
  sections: WritingSection[];
  showWordCounts?: boolean;
  selectedId?: string;
  onSelect: (id: string) => void;
  onMove: (id: string, index: number) => void;
};

export function WritingContents({ sections, selectedId, onSelect, onMove, showWordCounts = true }: Props) {
  const [draggingId, setDraggingId] = useState<string>();
  const [drop, setDrop] = useState<{ id: string; after: boolean }>();
  const [announcement, setAnnouncement] = useState("");
  const reorderModifier = /Mac|iPhone|iPad|iPod/i.test(navigator.platform) ? "Option (⌥)" : "Alt";

  function move(id: string, index: number) {
    const section = sections.find((item) => item.id === id);
    if (!section || index < 0 || index >= sections.length) return;
    onMove(id, index);
    setAnnouncement(`${section.title} moved to position ${index + 1} of ${sections.length}.`);
  }

  function endDrag() { setDraggingId(undefined); setDrop(undefined); }

  function dropAfter(event: DragEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY >= rect.top + rect.height / 2;
  }

  return <nav className="writing-contents" aria-label="Manuscript contents" onDragLeave={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrop(undefined);
  }}>
    <span className="visually-hidden" role="status">{announcement}</span>
    {sections.map((section, index) => <div key={section.id}
      className={`binder-section ${selectedId === section.id ? "current" : ""} ${draggingId === section.id ? "dragging" : ""} ${drop?.id === section.id && draggingId !== section.id ? drop.after ? "drop-after" : "drop-before" : ""}`}
      onDragOver={(event) => {
        if (!draggingId) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDrop({ id: section.id, after: dropAfter(event) });
        const container = event.currentTarget.parentElement!;
        const bounds = container.getBoundingClientRect();
        if (event.clientY < bounds.top + 36) container.scrollTop -= 12;
        else if (event.clientY > bounds.bottom - 36) container.scrollTop += 12;
      }}
      onDrop={(event) => {
        if (!draggingId) return;
        event.preventDefault();
        const from = sections.findIndex((item) => item.id === draggingId);
        const insertion = index + (dropAfter(event) ? 1 : 0);
        const to = insertion - (from < insertion ? 1 : 0);
        if (from >= 0 && from !== to) move(draggingId, to);
        endDrag();
      }}>
      <button type="button" className={`binder-section-open ${selectedId === section.id ? "selected" : ""}`}
        aria-current={selectedId === section.id ? "true" : undefined}
        title={`Drag to reorder, or use ${reorderModifier} + ↑ / ↓`}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData("text/plain", section.id);
          event.dataTransfer.effectAllowed = "move";
          setDraggingId(section.id);
        }}
        onDragEnd={endDrag}
        onKeyDown={(event) => {
          if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            event.preventDefault();
            move(section.id, index + (event.key === "ArrowUp" ? -1 : 1));
          }
        }}
        onClick={() => onSelect(section.id)}>
        <span><DotsSixVerticalIcon className="binder-drag-handle" size={14} aria-hidden="true" /><i>{section.kind === "part" ? "P" : String(index + 1).padStart(2, "0")}</i><strong>{section.title}</strong></span>
        {showWordCounts && <small>{section.wordCount ?? 0}</small>}
      </button>
      <div className="binder-move-controls">
        <button type="button" disabled={index === 0} aria-label={`Move ${section.title} up`} title="Move up" onClick={() => move(section.id, index - 1)}><ArrowUpIcon size={12} /></button>
        <button type="button" disabled={index === sections.length - 1} aria-label={`Move ${section.title} down`} title="Move down" onClick={() => move(section.id, index + 1)}><ArrowDownIcon size={12} /></button>
      </div>
    </div>)}
  </nav>;
}
