import { BookRecord } from "../types/book";
import { listReadingPlans, markReadingPlanNotified, planStart } from "./readingPlans";

export type ReminderPreferences = { enabled: boolean; defaultMinutes: number };
const STORAGE_KEY = "arrakis-reading-reminders-v1";

export function getReminderPreferences(): ReminderPreferences {
  try { return { enabled: false, defaultMinutes: 10, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") }; }
  catch { return { enabled: false, defaultMinutes: 10 }; }
}

export function saveReminderPreferences(preferences: ReminderPreferences) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  window.dispatchEvent(new CustomEvent("arrakis-reading-reminders-change"));
}

async function permissionGranted(request: boolean) {
  if ("__TAURI_INTERNALS__" in window) {
    const notification = await import("@tauri-apps/plugin-notification");
    if (await notification.isPermissionGranted()) return true;
    return request && await notification.requestPermission() === "granted";
  }
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  return request && await Notification.requestPermission() === "granted";
}

export async function enableReadingReminders(defaultMinutes: number) {
  const granted = await permissionGranted(true);
  if (granted) saveReminderPreferences({ enabled: true, defaultMinutes });
  return granted;
}

export function disableReadingReminders() {
  saveReminderPreferences({ ...getReminderPreferences(), enabled: false });
}

async function deliver(title: string, body: string) {
  if ("__TAURI_INTERNALS__" in window) {
    const { sendNotification } = await import("@tauri-apps/plugin-notification");
    sendNotification({ title, body, autoCancel: true });
  } else if (Notification.permission === "granted") new Notification(title, { body });
}

export async function checkReadingReminders(books: BookRecord[], now = Date.now()) {
  const preferences = getReminderPreferences();
  if (!preferences.enabled || !await permissionGranted(false)) return;
  const booksById = new Map(books.map((book) => [book.id, book]));
  for (const plan of listReadingPlans()) {
    if (plan.status !== "planned" || plan.notifiedAt) continue;
    const minutes = plan.reminderMinutes ?? preferences.defaultMinutes;
    const reminderAt = planStart(plan) - minutes * 60_000;
    const staleAt = planStart(plan) + Math.min(plan.duration, 30) * 60_000;
    if (now < reminderAt || now > staleAt) continue;
    const book = booksById.get(plan.bookId);
    await deliver("Your reading time is approaching", `${book?.title ?? "Your book"} · ${plan.duration} quiet minutes`);
    markReadingPlanNotified(plan.id, now);
  }
}
