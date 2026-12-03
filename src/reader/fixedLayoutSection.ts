type FixedLayoutSectionFit = {
  landscape: boolean;
  dispose: () => void;
};

function viewportSize(doc: Document) {
  const content = doc.querySelector<HTMLMetaElement>('meta[name="viewport"]')?.content;
  if (!content) return;

  const values = new Map(
    content
      .split(/[,;\s]+/)
      .map((part) => part.split("=").map((value) => value.trim()))
      .filter((entry): entry is [string, string] => entry.length === 2),
  );
  const width = Number.parseFloat(values.get("width") ?? "");
  const height = Number.parseFloat(values.get("height") ?? "");
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
  return { width, height };
}

/**
 * Foliate handles books that are wholly fixed-layout, but an EPUB can also mix
 * reflowable chapters with fixed-layout spine items. Those items are opened by
 * the paginator and need to be fitted to the visible part of its iframe.
 */
export function fitFixedLayoutSection(doc: Document): FixedLayoutSectionFit | undefined {
  const viewport = viewportSize(doc);
  const frame = doc.defaultView?.frameElement as HTMLIFrameElement | null;
  const renderer = frame?.getRootNode() instanceof ShadowRoot
    ? (frame.getRootNode() as ShadowRoot).host as HTMLElement
    : null;
  if (!viewport || !frame || !renderer || renderer.localName !== "foliate-paginator") return;

  const style = doc.createElement("style");
  style.dataset.arrakisFixedLayout = "";
  doc.head.append(style);

  let frameId = 0;
  const update = () => {
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(() => {
      const frameRect = frame.getBoundingClientRect();
      const rendererRect = renderer.getBoundingClientRect();
      const visibleWidth = Math.max(0, Math.min(frameRect.right, rendererRect.right) - Math.max(frameRect.left, rendererRect.left));
      const visibleHeight = Math.max(0, Math.min(frameRect.bottom, rendererRect.bottom) - Math.max(frameRect.top, rendererRect.top));
      if (!visibleWidth || !visibleHeight) return;

      const scale = Math.min(visibleWidth / viewport.width, visibleHeight / viewport.height, 1);
      style.textContent = `
        html {
          display: flex !important;
          align-items: flex-start !important;
          justify-content: flex-start !important;
          overflow: hidden !important;
        }
        body {
          box-sizing: border-box !important;
          flex: none !important;
          width: ${viewport.width}px !important;
          height: ${viewport.height}px !important;
          min-width: ${viewport.width}px !important;
          min-height: ${viewport.height}px !important;
          margin: 0 !important;
          zoom: ${scale} !important;
        }
        img, svg {
          max-width: none !important;
          max-height: none !important;
        }
      `;
    });
  };

  const observer = new ResizeObserver(update);
  observer.observe(renderer);
  update();

  return {
    landscape: viewport.width > viewport.height,
    dispose: () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      style.remove();
    },
  };
}
