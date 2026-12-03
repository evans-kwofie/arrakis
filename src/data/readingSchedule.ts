import { ReadingActivity } from "./readingActivity";
import { planEnd, planStart, ReadingPlan } from "./readingPlans";

export type ReadingSessionState = "planned" | "completed" | "missed" | "skipped";

export function activityMatchesPlan(plan: ReadingPlan, activity: ReadingActivity[]) {
  const start = planStart(plan) - 20 * 60_000;
  const end = planEnd(plan) + 60 * 60_000;
  return activity.some((entry) => entry.bookId === plan.bookId && entry.date === plan.date && entry.lastAt >= start && entry.firstAt <= end);
}

export function readingPlanState(plan: ReadingPlan, activity: ReadingActivity[], now = Date.now()): ReadingSessionState {
  if (plan.status === "skipped") return "skipped";
  if (plan.status === "completed" || activityMatchesPlan(plan, activity)) return "completed";
  if (planEnd(plan) < now) return "missed";
  return "planned";
}

export function isUnplannedActivity(entry: ReadingActivity, plans: ReadingPlan[]) {
  return !plans.some((plan) => plan.bookId === entry.bookId && plan.date === entry.date && entry.lastAt >= planStart(plan) - 20 * 60_000 && entry.firstAt <= planEnd(plan) + 60 * 60_000);
}
