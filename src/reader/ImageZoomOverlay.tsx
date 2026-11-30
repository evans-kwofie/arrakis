import { useEffect, useState } from "react";
import { MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon, XIcon } from "@phosphor-icons/react";
import "./ImageZoomOverlay.css";

export type ZoomImage = { src: string; alt: string };

type Props = { image: ZoomImage; onClose: () => void };

const MIN_SCALE = 0.75;
const MAX_SCALE = 3;
const SCALE_STEP = 0.25;

export function ImageZoomOverlay({ image, onClose }: Props) {
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "+" || event.key === "=") setScale((value) => Math.min(MAX_SCALE, value + SCALE_STEP));
      if (event.key === "-") setScale((value) => Math.max(MIN_SCALE, value - SCALE_STEP));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const changeScale = (amount: number) => setScale((value) => Math.max(MIN_SCALE, Math.min(MAX_SCALE, value + amount)));

  return <div className="image-zoom-overlay" role="dialog" aria-modal="true" aria-label={image.alt ? `Enlarged image: ${image.alt}` : "Enlarged book image"} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="image-zoom-toolbar">
      <button onClick={() => changeScale(-SCALE_STEP)} disabled={scale <= MIN_SCALE} aria-label="Zoom out"><MagnifyingGlassMinusIcon weight="regular" /></button>
      <button className="image-zoom-level" onClick={() => setScale(1)} aria-label="Reset zoom">{Math.round(scale * 100)}%</button>
      <button onClick={() => changeScale(SCALE_STEP)} disabled={scale >= MAX_SCALE} aria-label="Zoom in"><MagnifyingGlassPlusIcon weight="regular" /></button>
    </div>
    <button className="image-zoom-close" onClick={onClose} aria-label="Close image"><XIcon weight="regular" /></button>
    <div className="image-zoom-stage" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <img src={image.src} alt={image.alt} style={{ transform: `scale(${scale})` }} />
    </div>
    <p className="image-zoom-hint">Use + and − to zoom · Esc to close</p>
  </div>;
}
