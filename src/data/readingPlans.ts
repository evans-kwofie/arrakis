export type ReadingPlanStatus = "planned" | "completed" | "skipped";

export type ReadingPlan = {
  id: string;
  bookId: string;
  date: string;
  time: string;
  duration: number;
  completed: boolean;
  status: ReadingPlanStatus;
  reminderMinutes: number | null;
  notifiedAt?: number;
  createdAt: number;
};

export type ReadingPlanInput = Pick<ReadingPlan, "bookId" | "date" | "time" | "duration"> & {
  reminderMinutes?: number | null;
};

const STORAGE_KEY = "arrakis-reading-plans-v1";

function normalize(plan: Partial<ReadingPlan> & Pick<ReadingPlan, "id" | "bookId" | "date" | "time" | "duration" | "createdAt">): ReadingPlan {
  const status = plan.status ?? (plan.completed ? "completed" : "planned");
  return { ...plan, completed: status === "completed", status, reminderMinutes: plan.reminderMinutes ?? null };
}

export function listReadingPlans(): ReadingPlan[] {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value ? (JSON.parse(value) as ReadingPlan[]).map(normalize) : [];
  } catch { return []; }
}

function save(plans: ReadingPlan[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(plans));
  window.dispatchEvent(new CustomEvent("arrakis-reading-plans-change"));
}

export function createReadingPlan(input: ReadingPlanInput) {
  const plan: ReadingPlan = { ...input, id: crypto.randomUUID(), completed: false, status: "planned", reminderMinutes: input.reminderMinutes ?? null, createdAt: Date.now() };
  save([...listReadingPlans(), plan]);
  return plan;
}

export function updateReadingPlan(id: string, input: Partial<ReadingPlanInput>) {
  save(listReadingPlans().map((plan) => plan.id === id ? { ...plan, ...input, notifiedAt: undefined } : plan));
}

export function setReadingPlanStatus(id: string, status: ReadingPlanStatus) {
  save(listReadingPlans().map((plan) => plan.id === id ? { ...plan, status, completed: status === "completed" } : plan));
}

export function toggleReadingPlan(id: string) {
  const plan = listReadingPlans().find((item) => item.id === id);
  if (plan) setReadingPlanStatus(id, plan.status === "completed" ? "planned" : "completed");
}

export function markReadingPlanNotified(id: string, timestamp = Date.now()) {
  save(listReadingPlans().map((plan) => plan.id === id ? { ...plan, notifiedAt: timestamp } : plan));
}

export function deleteReadingPlan(id: string) {
  save(listReadingPlans().filter((plan) => plan.id !== id));
}

export function deleteReadingPlansForBook(bookId: string) {
  save(listReadingPlans().filter(plan => plan.bookId !== bookId));
}

export function planStart(plan: Pick<ReadingPlan, "date" | "time">) {
  return new Date(`${plan.date}T${plan.time}:00`).getTime();
}

export function planEnd(plan: Pick<ReadingPlan, "date" | "time" | "duration">) {
  return planStart(plan) + plan.duration * 60_000;
}
