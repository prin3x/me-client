import moment, { Moment } from "moment";
import Link from "next/link";
import React, { useState } from "react";
import { floorLabel } from "./booking-utils";

export type RoomInfo = {
  id: string | number;
  name: string;
  capacity?: number;
  floor?: string;
  description?: string;
  imageUrl?: string;
};

const clean = (v?: string | null) => {
  const t = (v ?? "").trim();
  return t === "undefined" || t === "null" ? "" : t;
};

/** "Free now until 14:00", "In use until 11:00 · Sprint planning", … */
export function roomDayStatus(
  roomId: string | number,
  events: any[] | undefined,
  day: string,
  now: Moment = moment(),
): { tone: "free" | "busy" | "neutral"; text: string } {
  const dayStart = moment(day).startOf("day");
  const dayEnd = dayStart.clone().add(1, "day");
  const bookings = (events || [])
    .filter(
      (ev) =>
        String(ev.roomId) === String(roomId) &&
        moment(ev.start).isBefore(dayEnd) &&
        moment(ev.end).isAfter(dayStart),
    )
    .sort((a, b) => moment(a.start).diff(moment(b.start)));

  if (!dayStart.isSame(now, "day")) {
    if (!bookings.length) return { tone: "free", text: "No bookings this day" };
    return {
      tone: "neutral",
      text: `${bookings.length} booking${bookings.length === 1 ? "" : "s"} this day`,
    };
  }

  const current = bookings.find(
    (ev) => moment(ev.start).isSameOrBefore(now) && moment(ev.end).isAfter(now),
  );
  if (current) {
    return {
      tone: "busy",
      text: `In use until ${moment(current.end).format("HH:mm")} · ${current.title}`,
    };
  }
  const next = bookings.find((ev) => moment(ev.start).isAfter(now));
  if (next) {
    return {
      tone: "free",
      text: `Free now until ${moment(next.start).format("HH:mm")}`,
    };
  }
  return { tone: "free", text: "Free for the rest of today" };
}

/** Hover card for a room column header: photo, details and today's status. */
function RoomInfoCard({
  room,
  status,
}: {
  room: RoomInfo;
  status?: { tone: "free" | "busy" | "neutral"; text: string };
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const description = clean(room.description);
  const toneColor =
    status?.tone === "busy"
      ? "#b91c1c"
      : status?.tone === "free"
        ? "#15803d"
        : "#475569";

  return (
    <div className="booking-room-card">
      {room.imageUrl && !imageFailed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={room.imageUrl}
          alt={room.name}
          loading="lazy"
          onError={() => setImageFailed(true)}
          className="booking-room-card-photo"
        />
      ) : (
        <div className="booking-room-card-photo booking-room-card-nophoto">
          No photo
        </div>
      )}
      <div className="booking-room-card-body">
        <div className="booking-room-card-name">{room.name}</div>
        <div className="booking-room-card-meta">
          {floorLabel(room.floor)}
          {room.capacity ? ` · ${room.capacity} seats` : ""}
        </div>
        {description && (
          <div className="booking-room-card-desc">{description}</div>
        )}
        {status && (
          <div
            className="booking-room-card-status"
            style={{ color: toneColor }}
          >
            <span
              className="booking-room-card-dot"
              style={{ background: toneColor }}
            />
            {status.text}
          </div>
        )}
        <Link href={`/booking/${room.id}`}>
          <a className="booking-room-card-link">Room details →</a>
        </Link>
      </div>
    </div>
  );
}

export default RoomInfoCard;
