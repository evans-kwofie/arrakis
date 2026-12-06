import { WritingSectionKind, WritingSectionMeta } from "./types";

const omittedByDefault = new Set<WritingSectionKind>([
  "half-title", "title-page", "copyright", "dedication", "epigraph", "scene",
]);

export function isIncludedInContents(section: WritingSectionMeta) {
  // A generated contents page never links to itself or another contents page.
  return section.kind !== "contents" && (section.includeInContents ?? !omittedByDefault.has(section.kind));
}

export function contentsEntries(sections: WritingSectionMeta[]) {
  return sections.filter(isIncludedInContents).sort((a, b) => a.order - b.order);
}
