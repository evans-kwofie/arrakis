import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { closeHistory } from "@tiptap/pm/history";
import "./InsertSymbol.css";

const symbols = [
  { character: "©", name: "Copyright" },
  { character: "®", name: "Registered trademark" },
  { character: "™", name: "Trademark" },
  { character: "—", name: "Em dash" },
  { character: "–", name: "En dash" },
  { character: "…", name: "Ellipsis" },
  { character: "•", name: "Bullet" },
  { character: "§", name: "Section sign" },
  { character: "¶", name: "Paragraph sign" },
  { character: "°", name: "Degree" },
  { character: "†", name: "Dagger" },
  { character: "‡", name: "Double dagger" },
];

export function InsertSymbol({ editor }: { editor: Editor }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const selection = useRef({ from: 1, to: 1 });
  const storedMarks = useRef(editor.state.storedMarks);

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const bounds = panel.current.getBoundingClientRect();
    setPosition({
      left: Math.max(8, Math.min(anchor.left, window.innerWidth - bounds.width - 8)),
      top: Math.max(8, anchor.bottom + bounds.height + 8 <= window.innerHeight
        ? anchor.bottom + 6 : anchor.top - bounds.height - 6),
    });
    buttons.current[0]?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    const reposition = () => setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("keydown", escape);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("resize", reposition);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      const { from, to } = editor.state.selection;
      selection.current = { from, to };
      storedMarks.current = editor.state.storedMarks;
    }
    setOpen(!open);
  }

  function insert(character: string) {
    // Treat a picker insertion as its own undo step, apart from nearby typing.
    editor.view.dispatch(closeHistory(editor.state.tr));
    editor.chain().focus().setTextSelection(selection.current).command(({ tr }) => {
      if (storedMarks.current) tr.setStoredMarks(storedMarks.current);
      return true;
    }).insertContent(character).run();
    editor.view.dispatch(closeHistory(editor.state.tr));
    setOpen(false);
  }

  return <>
    <button ref={trigger} type="button" className={open ? "active manuscript-symbol-trigger" : "manuscript-symbol-trigger"}
      aria-label="Insert symbol" title="Insert symbol" aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open ? id : undefined} onMouseDown={(event) => event.preventDefault()} onClick={toggle}>
      <span aria-hidden="true">Ω</span><span>Symbol</span>
    </button>
    {open && createPortal(<div ref={panel} id={id} className="manuscript-symbol-picker" role="dialog" aria-label="Insert symbol" style={position}>
      <header>Insert symbol</header>
      <div className="manuscript-symbol-grid">
        {symbols.map(({ character, name }, index) => <button key={character} type="button"
          ref={(element) => { buttons.current[index] = element; }} aria-label={`Insert ${name}`} title={name}
          onClick={() => insert(character)} onKeyDown={(event) => {
            const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[event.key];
            let next: number | undefined;
            if (delta !== undefined) next = (index + delta + symbols.length) % symbols.length;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = symbols.length - 1;
            if (next !== undefined) { event.preventDefault(); buttons.current[next]?.focus(); }
            if (event.key === "Tab" && ((event.shiftKey && index === 0) || (!event.shiftKey && index === symbols.length - 1))) {
              event.preventDefault(); setOpen(false); trigger.current?.focus();
            }
          }}>
          <span aria-hidden="true">{character}</span><small>{name}</small>
        </button>)}
      </div>
    </div>, document.body)}
  </>;
}
