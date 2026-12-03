import { useEffect, useId, useRef, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react/dist/icons/CaretDown";
import { CheckIcon } from "@phosphor-icons/react/dist/icons/Check";
import "./Select.css";

export type SelectOption = { value: string; label: string; disabled?: boolean };

type Props = {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
};

export function Select({ value, options, onChange, ariaLabel, disabled = false, className = "" }: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", close); window.removeEventListener("keydown", escape); };
  }, [open]);

  function move(direction: 1 | -1) {
    if (!options.length) return;
    if (!open) setOpen(true);
    setActiveIndex((current) => {
      let next = current;
      do next = (next + direction + options.length) % options.length;
      while (options[next]?.disabled && next !== current);
      return next;
    });
  }

  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    setOpen(false);
    trigger.current?.focus();
  }

  return <div ref={root} className={`ui-select ${open ? "open" : ""} ${className}`.trim()}>
    <button ref={trigger} type="button" className="ui-select-trigger" disabled={disabled || !options.length} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`} onClick={() => setOpen((current) => { if (!current) setActiveIndex(selectedIndex); return !current; })} onKeyDown={(event) => {
      if (event.key === "ArrowDown") { event.preventDefault(); move(1); }
      else if (event.key === "ArrowUp") { event.preventDefault(); move(-1); }
      else if (event.key === "Enter" && open) { event.preventDefault(); choose(activeIndex); }
      else if (event.key === "Home") { event.preventDefault(); setOpen(true); setActiveIndex(0); }
      else if (event.key === "End") { event.preventDefault(); setOpen(true); setActiveIndex(options.length - 1); }
    }}><span>{selected?.label ?? "Select"}</span><CaretDownIcon size={12} weight="bold" /></button>
    {open && <div id={`${id}-list`} className="ui-select-menu" role="listbox" aria-label={ariaLabel}>{options.map((option, index) => <button type="button" role="option" aria-selected={option.value === value} disabled={option.disabled} className={`${option.value === value ? "selected" : ""} ${index === activeIndex ? "active" : ""}`.trim()} key={option.value} onPointerEnter={() => setActiveIndex(index)} onClick={() => choose(index)}><span>{option.label}</span>{option.value === value && <CheckIcon size={12} weight="bold" />}</button>)}</div>}
  </div>;
}
