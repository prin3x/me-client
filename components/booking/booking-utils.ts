import moment, { Moment } from "moment";

/** Hours outside the bookable day (07:00–19:30) in the time pickers. */
export const DISABLED_HOURS = [0, 1, 2, 3, 4, 5, 6, 20, 21, 22, 23];

/** Start of the current half-hour slot; anything before it is "past". */
export function currentSlotStart(now: Moment = moment()): Moment {
  const slot = now.clone().startOf("minute");
  return slot.minutes(slot.minutes() < 30 ? 0 : 30);
}

export function isPastSlot(start: Date | Moment, now: Moment = moment()) {
  return moment(start).isBefore(currentSlotStart(now));
}

/**
 * For antd pickers with time: hide out-of-hours times and, on today, the
 * half hours that have already passed.
 */
export function disabledTimeFor(current?: Moment | null) {
  const today = !!current && moment(current).isSame(moment(), "day");
  const open = currentSlotStart();
  return {
    disabledHours: () => {
      const past = today
        ? Array.from({ length: open.hours() }, (_, h) => h)
        : [];
      return Array.from(new Set([...DISABLED_HOURS, ...past]));
    },
    disabledMinutes: (hour: number) =>
      today && hour === open.hours() && open.minutes() === 30 ? [0] : [],
  };
}

/** Room ids with a booking overlapping [start, end), from loaded events. */
export function busyRoomIds(
  events: any[] | undefined,
  start: Date | Moment,
  end: Date | Moment,
  excludeEventId?: number | string,
): Set<number> {
  const s = moment(start);
  const e = moment(end);
  const busy = new Set<number>();
  for (const ev of events || []) {
    if (excludeEventId != null && String(ev.id) === String(excludeEventId)) {
      continue;
    }
    if (moment(ev.start).isBefore(e) && moment(ev.end).isAfter(s)) {
      busy.add(Number(ev.roomId));
    }
  }
  return busy;
}

export function apiErrorMessage(e: any, fallback: string): string {
  const apiMessage = e?.response?.data?.message || e?.response?.data?.error;
  const text = Array.isArray(apiMessage)
    ? apiMessage.join(", ")
    : apiMessage || fallback;
  return String(text).includes("Duplicated Booking")
    ? "That room is already booked at that time. Please choose another room or time."
    : String(text);
}

/* ---- Floors ---- */

const naturalCompare = (a: string, b: string) =>
  String(a ?? "").localeCompare(String(b ?? ""), undefined, {
    numeric: true,
    sensitivity: "base",
  });

/** "2" → "Floor 2"; non-numeric names (e.g. "Rooftop") are shown as-is. */
export function floorLabel(floor?: string | number | null): string {
  const f = String(floor ?? "").trim();
  if (!f) return "No floor";
  return /^\d+$/.test(f) ? `Floor ${f}` : f;
}

/** Floor names sorted naturally (2 before 10). */
export function sortFloors<T extends string>(floors: T[]): T[] {
  return [...floors].sort(naturalCompare);
}

/** Rooms ordered by floor, then the admin's order, then id. */
export function sortRoomsByFloor<T extends { floor?: any; order?: number; id: number }>(
  rooms: T[],
): T[] {
  return [...rooms].sort(
    (a, b) =>
      naturalCompare(a.floor, b.floor) ||
      (a.order ?? 0) - (b.order ?? 0) ||
      a.id - b.id,
  );
}

/** Groups already-sorted rooms by floor, keeping order. */
export function groupRoomsByFloor<T extends { floor?: any }>(
  rooms: T[],
): { floor: string; rooms: T[] }[] {
  const groups: { floor: string; rooms: T[] }[] = [];
  for (const room of rooms) {
    const floor = String(room.floor ?? "");
    const last = groups[groups.length - 1];
    if (last && last.floor === floor) last.rooms.push(room);
    else groups.push({ floor, rooms: [room] });
  }
  return groups;
}
