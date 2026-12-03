import { ReactNode, useEffect, useRef, useState } from "react";
import { CaretRightIcon } from "@phosphor-icons/react/dist/icons/CaretRight";
import { CheckIcon } from "@phosphor-icons/react/dist/icons/Check";
import "./DropdownMenu.css";

export type DropdownMenuItem = {
  id: string;
  label: string;
  selected?: boolean;
  color?: string;
  disabled?: boolean;
};

type Props = {
  label: string;
  detail?: string;
  icon?: ReactNode;
  items: DropdownMenuItem[];
  emptyText?: string;
  placement?: "top" | "bottom";
  className?: string;
  onSelect: (id: string) => void | Promise<void>;
};

export function DropdownMenu({ label, detail, icon, items, emptyText = "Nothing here yet.", placement = "bottom", className = "", onSelect }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", close); window.removeEventListener("keydown", escape); };
  }, [open]);

  function focusItem(index: number) {
    if (!items.length) return;
    let next = (index + items.length) % items.length;
    while (items[next]?.disabled && next < items.length - 1) next += 1;
    itemRefs.current[next]?.focus();
  }

  return <div ref={root} className={`ui-dropdown ui-dropdown-${placement} ${open ? "open" : ""} ${className}`.trim()}>
    <button ref={trigger} type="button" className="ui-dropdown-trigger" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((current) => !current)} onKeyDown={(event) => {
      if (["ArrowDown", "Enter", " "].includes(event.key) && !open) { event.preventDefault(); setOpen(true); window.setTimeout(() => focusItem(0)); }
    }}><span className="ui-dropdown-trigger-icon">{icon}</span><span className="ui-dropdown-trigger-copy"><strong>{label}</strong>{detail && <small>{detail}</small>}</span><CaretRightIcon className="ui-dropdown-caret" size={13} weight="bold" /></button>
    {open && <div className="ui-dropdown-menu" role="menu" aria-label={label}>{items.length ? items.map((item, index) => <button ref={(element) => { itemRefs.current[index] = element; }} type="button" role="menuitemcheckbox" aria-checked={Boolean(item.selected)} disabled={item.disabled} key={item.id} onClick={() => void onSelect(item.id)} onKeyDown={(event) => {
      if (event.key === "ArrowDown") { event.preventDefault(); focusItem(index + 1); }
      if (event.key === "ArrowUp") { event.preventDefault(); focusItem(index - 1); }
    }}><span>{item.color && <i style={{ background: item.color }} />}{item.label}</span><b className={item.selected ? "selected" : ""}>{item.selected && <CheckIcon size={11} weight="bold" />}</b></button>) : <p>{emptyText}</p>}</div>}
  </div>;
}
