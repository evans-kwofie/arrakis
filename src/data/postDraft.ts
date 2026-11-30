export type PostDraft = {
  title: string;
  body: string;
  selectedSourceIds: string[];
  updatedAt: number;
};

const DRAFT_KEY = "arrakis-annotation-post-draft";

export function loadPostDraft(): PostDraft | undefined {
  try {
    const value = localStorage.getItem(DRAFT_KEY);
    return value ? JSON.parse(value) as PostDraft : undefined;
  } catch {
    return undefined;
  }
}

export function savePostDraft(draft: PostDraft) {
  localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
}
