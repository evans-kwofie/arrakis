export type ReadingGoal = { year: number; target: number };

const STORAGE_KEY = "arrakis-reading-goal-v1";

export function getReadingGoal(year = new Date().getFullYear()): ReadingGoal | undefined {
  try {
    const goals = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as ReadingGoal[];
    return goals.find((goal) => goal.year === year);
  } catch { return; }
}

export function saveReadingGoal(goal: ReadingGoal) {
  let goals: ReadingGoal[] = [];
  try { goals = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as ReadingGoal[]; }
  catch { /* replace malformed local data */ }
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...goals.filter((item) => item.year !== goal.year), goal]));
}
