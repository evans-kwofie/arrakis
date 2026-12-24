export type BookRecord = {
  id: string;
  title: string;
  author: string;
  authors?: string[];
  publisher?: string;
  subjects?: string[];
  languages?: string[];
  publishedYear?: number;
  metadataChecked?: boolean;
  filename: string;
  format: string;
  file: ArrayBuffer | Blob;
  fileSize: number;
  contentHash?: string;
  cover?: ArrayBuffer | Blob;
  coverType?: string;
  coverChecked?: boolean;
  accent: string;
  importedAt: number;
  lastLocation?: string;
  lastReadAt?: number;
  finishedAt?: number;
  rating?: number;
  review?: string;
  reviewedAt?: number;
  progress: number;
};

export type BookCollection = {
  id: string;
  name: string;
  description: string;
  color: string;
  bookIds: string[];
  createdAt: number;
};

export type TocItem = {
  label: string;
  href: string;
  subitems?: TocItem[];
};

export type FoliateBook = {
  metadata?: { title?: unknown; author?: unknown; publisher?: unknown; subject?: unknown; language?: unknown; published?: unknown };
  toc?: TocItem[];
  dir?: "ltr" | "rtl";
  sections?: Array<{ id?: string; linear?: string; createDocument?: () => Promise<Document> }>;
  landmarks?: Array<{ label?: string; href: string; type: string[] }>;
  getCover?: () => Promise<Blob | null>;
  destroy?: () => void;
};

export type RelocateDetail = {
  cfi?: string;
  fraction?: number;
  section?: { current: number; total: number };
  location?: { current: number; next: number; total: number };
  tocItem?: TocItem;
};

export type FoliateTTS = {
  start: () => string | undefined;
  resume: () => string | undefined;
  prev: (paused?: boolean) => string | undefined;
  next: (paused?: boolean) => string | undefined;
  from: (range: Range) => string | undefined;
  setMark: (mark: string) => void;
};

export type FoliateViewElement = HTMLElement & {
  book?: FoliateBook;
  isFixedLayout?: boolean;
  renderer?: HTMLElement & {
    setStyles?: (styles: string) => void;
    goTo?: (target: { index: number; anchor?: number | (() => number) }) => Promise<void>;
    atStart?: boolean;
    atEnd?: boolean;
  };
  open: (file: File | Blob | string) => Promise<void>;
  init: (options: { lastLocation?: string; showTextStart?: boolean }) => Promise<void>;
  goTo: (target: string | number) => Promise<void>;
  select: (target: string) => Promise<void>;
  goToFraction: (fraction: number) => Promise<void>;
  goLeft: () => Promise<void>;
  goRight: () => Promise<void>;
  prev: () => Promise<void>;
  next: () => Promise<void>;
  initTTS: (granularity?: "word" | "sentence") => Promise<void>;
  tts?: FoliateTTS;
  lastLocation?: { range?: Range };
  getCFI: (index: number, range?: Range) => string;
  addAnnotation: (annotation: { value: string; [key: string]: unknown }) => Promise<unknown>;
  deleteAnnotation: (annotation: { value: string; [key: string]: unknown }) => Promise<unknown>;
  showAnnotation: (annotation: { value: string; [key: string]: unknown }) => Promise<void>;
  search: (options: { query: string; index?: number; matchCase?: boolean; matchDiacritics?: boolean; matchWholeWords?: boolean }) => AsyncIterable<unknown>;
  clearSearch: () => void;
  deselect: () => void;
  close: () => void;
};
