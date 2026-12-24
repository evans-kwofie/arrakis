import type { ReactNode } from "react";

type Block = { kind: "heading" | "paragraph"; text: string } | { kind: "list"; items: string[] };

// Release notes use a small Markdown subset: **Section** lines, "- " bullets,
// inline **bold** and blank-line paragraphs. Anything else shows as plain text.
export function parseReleaseNotes(source: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => { if (paragraph.length) blocks.push({ kind: "paragraph", text: paragraph.join(" ") }); paragraph = []; };
  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const bullet = line.match(/^[-*]\s+(.*)$/);
    const heading = line.match(/^(?:#{1,6}\s+(.+)|\*\*([^*]+)\*\*)$/);
    if (!line) { flush(); continue; }
    if (bullet) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last?.kind === "list") last.items.push(bullet[1]); else blocks.push({ kind: "list", items: [bullet[1]] });
    } else if (heading) { flush(); blocks.push({ kind: "heading", text: heading[1] ?? heading[2] }); }
    else paragraph.push(line);
  }
  flush();
  return blocks;
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={index}>{part.slice(2, -2)}</strong> : part);
}

export function ReleaseNotes({ source }: { source: string }) {
  return <div className="update-notes">{parseReleaseNotes(source).map((block, index) =>
    block.kind === "list" ? <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{inline(item)}</li>)}</ul>
      : block.kind === "heading" ? <h3 key={index}>{inline(block.text)}</h3>
        : <p key={index}>{inline(block.text)}</p>)}</div>;
}
