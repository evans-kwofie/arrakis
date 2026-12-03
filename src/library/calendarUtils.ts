import { dateKey } from "../data/readingActivity";

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const CALENDAR_START_HOUR = 4;
export const CALENDAR_END_HOUR = 24;
export const HOUR_HEIGHT = 64;

export function startOfWeek(date: Date) {
  const next = new Date(date);
  next.setHours(12, 0, 0, 0);
  next.setDate(next.getDate() - ((next.getDay() + 6) % 7));
  return next;
}

export function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

export function weekDates(anchor: Date) {
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function dateFromKey(value: string) {
  return new Date(`${value}T12:00:00`);
}

export function timeMinutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

export function timeFromMinutes(total: number) {
  const bounded = Math.max(0, Math.min(23 * 60 + 45, Math.round(total / 15) * 15));
  return `${String(Math.floor(bounded / 60)).padStart(2, "0")}:${String(bounded % 60).padStart(2, "0")}`;
}

export function formatTime(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatTimeRange(time: string, duration: number) {
  const start = timeMinutes(time);
  return `${formatTime(time)} – ${formatTime(timeFromMinutes(start + duration))}`;
}

export function keyFor(date: Date) { return dateKey(date.getTime()); }

const CALENDAR_COLORS = ["#6552d9", "#3f94a8", "#c56db7", "#b9783f", "#4d8e71", "#a95f73", "#5879b8", "#8870c8"];

export function calendarColor(key = "book") {
  const hash = [...key].reduce((total, character) => (total * 31 + character.charCodeAt(0)) >>> 0, 7);
  return CALENDAR_COLORS[hash % CALENDAR_COLORS.length];
}
