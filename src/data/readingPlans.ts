export type ReadingPlan = {
  id: string;
  bookId: string;
  date: string;
  time: string;
  duration: number;
  completed: boolean;
  createdAt: number;
};

const STORAGE_KEY = "arrakis-reading-plans-v1";

export function listReadingPlans(): ReadingPlan[] {
  try { const value = localStorage.getItem(STORAGE_KEY); return value ? JSON.parse(value) as ReadingPlan[] : []; }
  catch { return []; }
}

function save(plans: ReadingPlan[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(plans));
}

export function createReadingPlan(input: Omit<ReadingPlan, "id" | "completed" | "createdAt">) {
  const plan: ReadingPlan = { ...input, id: crypto.randomUUID(), completed: false, createdAt: Date.now() };
  save([...listReadingPlans(), plan]);
  return plan;
}

export function toggleReadingPlan(id: string) {
  save(listReadingPlans().map((plan) => plan.id === id ? { ...plan, completed: !plan.completed } : plan));
}

export function deleteReadingPlan(id: string) {
  save(listReadingPlans().filter((plan) => plan.id !== id));
}
