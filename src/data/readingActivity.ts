export type ReadingActivity = { bookId: string; date: string; sessions: number; moves: number; firstAt: number; lastAt: number; startProgress: number; endProgress: number };

const STORAGE_KEY = "arrakis-reading-activity-v1";
const SESSION_GAP = 30 * 60 * 1000;

export function dateKey(timestamp: number) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function listReadingActivity(): ReadingActivity[] {
  try { const value = localStorage.getItem(STORAGE_KEY); return value ? JSON.parse(value) as ReadingActivity[] : []; }
  catch { return []; }
}

export function recordReadingActivity(bookId: string, progress: number, timestamp = Date.now()) {
  const activity = listReadingActivity();
  const date = dateKey(timestamp);
  const index = activity.findIndex((entry) => entry.bookId === bookId && entry.date === date);
  if (index < 0) activity.push({ bookId, date, sessions: 1, moves: 1, firstAt: timestamp, lastAt: timestamp, startProgress: progress, endProgress: progress });
  else {
    const current = activity[index];
    activity[index] = { ...current, sessions: current.sessions + (timestamp - current.lastAt > SESSION_GAP ? 1 : 0), moves: current.moves + (Math.abs(current.endProgress - progress) > .0001 ? 1 : 0), lastAt: timestamp, endProgress: progress };
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(activity));
}
