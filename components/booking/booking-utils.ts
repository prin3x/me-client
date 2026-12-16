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
