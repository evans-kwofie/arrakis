import { MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon } from "@phosphor-icons/react";
import "./ReaderZoomControl.css";

type Props = { value: number; min: number; max: number; onChange: (value: number) => void };

const BASE_SIZE = 18;

export function ReaderZoomControl({ value, min, max, onChange }: Props) {
  const percentage = Math.round((value / BASE_SIZE) * 100);
  return <div className="reader-zoom-control" aria-label="Reader zoom controls">
    <button onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Zoom out"><MagnifyingGlassMinusIcon /></button>
    <button className="reader-zoom-value" onClick={() => onChange(BASE_SIZE)} aria-label={`Reset zoom, currently ${percentage}%`}>{percentage}%</button>
    <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Zoom in"><MagnifyingGlassPlusIcon /></button>
  </div>;
}
