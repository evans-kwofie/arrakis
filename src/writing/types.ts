export type WritingTemplate = "fiction" | "nonfiction" | "poetry" | "custom";
export type WritingSectionStatus = "planned" | "drafting" | "revising" | "complete";
export type WritingSectionKind =
  | "part" | "chapter" | "scene" | "section" | "poem"
  | "half-title" | "title-page" | "copyright" | "dedication" | "contents" | "epigraph" | "foreword" | "preface" | "introduction"
  | "acknowledgements" | "appendix" | "notes" | "author-bio";

export type WritingContent = {
  type: string;
  attrs?: Record<string, unknown>;
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  content?: WritingContent[];
};

export type WritingSectionMeta = {
  id: string;
  title: string;
  kind: WritingSectionKind;
  parentId?: string;
  order: number;
  status: WritingSectionStatus;
  wordCount?: number;
  wordTarget?: number;
  styleId?: string;
  includeInContents?: boolean;
  createdAt: number;
  updatedAt: number;
};

export type WritingSection = WritingSectionMeta & {
  projectId: string;
  content: WritingContent;
};

export type WritingAsset = {
  id: string;
  name: string;
  fileName: string;
  mediaType: string;
  size: number;
  createdAt: number;
  dataUrl?: string;
};

export type WritingCollaboratorRole =
  | "primary-author" | "co-author" | "foreword-author" | "editor" | "translator"
  | "cover-artist" | "illustrator" | "photographer" | "narrator";

export type WritingCollaborator = {
  id: string;
  role: WritingCollaboratorRole;
  firstName: string;
  middleName?: string;
  lastName: string;
};

export type WritingFont = {
  id: string;
  name: string;
  fileName: string;
  mediaType: string;
  size: number;
  createdAt: number;
  dataUrl?: string;
};

export type WritingSpacing = { top: number; right: number; bottom: number; left: number };
export type WritingTextAlignment = "left" | "center" | "right" | "justify";
export type WritingFontFamily = "literary" | "baskerville" | "charter" | "palatino" | "garamond" | "georgia" | "classic" | "book-antiqua" | "modern" | "avenir" | "helvetica" | "optima" | "gill-sans" | "trebuchet" | "system-mono" | "menlo" | "consolas" | "custom";

export type WritingTextStyle = {
  id: string;
  name: string;
  parentId?: string;
  fontFamily: WritingFontFamily;
  fontAssetId?: string;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  textTransform: "none" | "uppercase" | "small-caps";
  lineHeight: number;
  letterSpacing: number;
  paragraphSpacing: number;
  firstLineIndent: number;
  flushFirstParagraph: boolean;
  alignment: WritingTextAlignment;
  outerSpacing: WritingSpacing;
  innerSpacing: WritingSpacing;
  dropCap: { enabled: boolean; lines: number; letters: number; preserveQuote: boolean };
};

export type WritingDesign = {
  pageWidth: number;
  pagePadding: WritingSpacing;
  styles: WritingTextStyle[];
};

export type WritingProject = {
  id: string;
  title: string;
  subtitle?: string;
  author: string;
  language: string;
  template: WritingTemplate;
  description?: string;
  publisher?: string;
  publicationDate?: string;
  identifiers: Array<{ scheme: string; value: string }>;
  sections: WritingSectionMeta[];
  assets?: WritingAsset[];
  coverAssetId?: string;
  collaborators?: WritingCollaborator[];
  fonts?: WritingFont[];
  design?: WritingDesign;
  createdAt: number;
  updatedAt: number;
};

export type LoadedWritingProject = { project: WritingProject; sections: WritingSection[] };
