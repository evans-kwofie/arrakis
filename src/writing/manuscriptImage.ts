import { Node } from "@tiptap/react";
import { writingAssetDataUrl } from "../data/writingProjects";
import type { WritingProject } from "./types";

// Persist the project asset ID, never a temporary URL or another copy of the image.
export function manuscriptImage(project: () => WritingProject) {
  return Node.create({
    name: "image",
    group: "block",
    atom: true,
    draggable: true,
    addAttributes() {
      return {
        assetId: { default: null, parseHTML: (element) => element.getAttribute("data-asset-id") },
        alt: { default: "" },
      };
    },
    parseHTML() { return [{ tag: "img[data-asset-id]" }]; },
    renderHTML({ node }) {
      return ["img", { "data-asset-id": node.attrs.assetId, alt: node.attrs.alt }];
    },
    addNodeView() {
      return ({ node }) => {
        const dom = document.createElement("figure");
        dom.className = "manuscript-image";
        dom.contentEditable = "false";
        dom.dataset.assetId = String(node.attrs.assetId ?? "");
        const image = document.createElement("img");
        image.alt = String(node.attrs.alt ?? "");
        const status = document.createElement("span");
        status.textContent = "Loading image…";
        dom.append(status);
        let active = true;
        const current = project();
        const asset = current.assets?.find((item) => item.id === node.attrs.assetId);
        void (async () => {
          try {
            if (!asset) throw new Error("Missing image");
            const url = await writingAssetDataUrl(current.id, asset);
            if (!url) throw new Error("Missing image");
            image.src = url;
            await image.decode();
            if (active) dom.replaceChildren(image);
          } catch {
            if (active) status.textContent = "Image unavailable. Add it again from Images and assets.";
          }
        })();
        return { dom, destroy() { active = false; } };
      };
    },
  });
}
