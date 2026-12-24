export type SemanticPassage = { id: string; text: string; lexicalScore?: number };
export type SemanticHit = { id: string; score: number };
export type SemanticProgress = { message: string; progress: number };
export type SemanticRequest = { type: "search"; id: number; query: string; passages: SemanticPassage[] } | { type: "cancel"; id: number };
export type SemanticResponse = { id: number } & ({ type: "progress"; value: SemanticProgress } | { type: "results"; hits: SemanticHit[] } | { type: "error"; message: string });
export const SEMANTIC_RESULT_LIMIT = 30;

