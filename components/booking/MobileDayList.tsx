import { Button, Empty, Tag } from "antd";
import moment from "moment";
import React from "react";
import { roomDayStatus } from "./RoomInfoCard";
import {
  floorLabel,
  groupRoomsByFloor,
  sortRoomsByFloor,
} from "./booking-utils";

type Props = {
  day: string;
  rooms: any[];
  events: any[] | undefined;
  userId?: number;
  onOpen: (id: number) => void;
  onBook: (roomId: number) => void;
};

const TYPE_COLOR: Record<string, string> = {
  internal: "#5B97F5",
  external: "#F7AB50",
};

const clean = (v?: string | null) => {
  const t = (v ?? "").trim();
  return t === "undefined" || t === "null" ? "" : t;
};

/**
 * Phone layout for the booking calendar: the room-by-time grid can't fit a
 * phone screen, so list each room with that day's bookings instead.
 */
function MobileDayList({ day, rooms, events, userId, onOpen, onBook }: Props) {
  const dayStart = moment(day).startOf("day");
  const dayEnd = dayStart.clone().add(1, "day");
  const now = moment();

  const sortedRooms = sortRoomsByFloor(rooms);
  const groups = groupRoomsByFloor(sortedRooms);
  const multiFloor = groups.length > 1;

  if (!sortedRooms.length) {
    return <Empty description="No rooms on this floor" />;
  }

  const renderRoom = (room) => {
    const bookings = (events || [])
      .filter(
        (ev) =>
          Number(ev.roomId) === Number(room.id) &&
          moment(ev.start).isBefore(dayEnd) &&
          moment(ev.end).isAfter(dayStart),
      )
      .sort((a, b) => moment(a.start).diff(moment(b.start)));
    const dayOver =
      dayEnd.isSameOrBefore(now) ||
      (dayStart.isSame(now, "day") && now.hours() >= 19);

    return (
      <div
        key={room.id}
        style={{
          border: "1px solid #e5e7eb",
          borderRadius: 12,
          padding: 12,
          background: "#fff",
        }}
      >
        <div className="flex items-center justify-between">
          <div style={{ fontWeight: 700, fontSize: 15 }}>
            {room.name}
            {room.capacity ? (
              <span style={{ fontWeight: 400, color: "#888" }}>
                {" "}
                · {room.capacity} คน
              </span>
            ) : null}
          </div>
          <Button
            size="small"
            type="primary"
            shape="round"
            disabled={dayOver}
            onClick={() => onBook(room.id)}
          >
            Book
          </Button>
        </div>
        {clean(room.description) && (
          <div
            style={{
              fontSize: 12,
              color: "#64748b",
              marginTop: 2,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {clean(room.description)}
          </div>
        )}
        {(() => {
          // Today only: is it free right now? (Other days list bookings.)
          if (!dayStart.isSame(now, "day") || bookings.length === 0)
            return null;
          const status = roomDayStatus(room.id, events, day, now);
          return (
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                marginTop: 4,
                color: status.tone === "busy" ? "#b91c1c" : "#15803d",
              }}
            >
              {status.text}
            </div>
          );
        })()}
        {bookings.length === 0 ? (
          <div style={{ color: "#16a34a", fontSize: 13, marginTop: 6 }}>
            Free all day
          </div>
        ) : (
          <div className="flex flex-col gap-2" style={{ marginTop: 8 }}>
            {bookings.map((ev) => {
              const multiDay = !moment(ev.start).isSame(ev.end, "day");
              const time = multiDay
                ? `${moment(ev.start).format("D MMM HH:mm")} – ${moment(ev.end).format("D MMM HH:mm")}`
                : `${moment(ev.start).format("HH:mm")} – ${moment(ev.end).format("HH:mm")}`;
              const by = [
                clean(ev.staffContactDetail?.nameTH),
                clean(ev.staffContactDetail?.position),
              ]
                .filter(Boolean)
                .join(" ");
              const own =
                userId != null && Number(ev.createdBy) === Number(userId);
              const past = moment(ev.end).isBefore(now);
              return (
                <div
                  key={ev.id}
                  role="button"
                  onClick={() => onOpen(ev.id)}
                  style={{
                    display: "flex",
                    gap: 10,
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "#f8fafc",
                    borderLeft: `4px solid ${TYPE_COLOR[ev.type] || "#5B97F5"}`,
                    opacity: past ? 0.55 : 1,
                    cursor: "pointer",
                  }}
                >
                  <div
                    style={{
                      minWidth: 92,
                      fontSize: 13,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {time}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 14,
                        wordBreak: "break-word",
                      }}
                    >
                      {ev.title}{" "}
                      {own && (
                        <Tag color="blue" style={{ marginLeft: 4 }}>
                          You
                        </Tag>
                      )}
                    </div>
                    {by && (
                      <div style={{ fontSize: 12, color: "#666" }}>By {by}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => (
        <React.Fragment key={group.floor}>
          {multiFloor && (
            <div
              style={{
                position: "sticky",
                top: 0,
                zIndex: 2,
                background: "#1e3a8a",
                color: "#fff",
                fontWeight: 700,
                fontSize: 14,
                borderRadius: 8,
                padding: "6px 12px",
                marginTop: 4,
              }}
            >
              {floorLabel(group.floor)} · {group.rooms.length}{" "}
              {group.rooms.length === 1 ? "room" : "rooms"}
            </div>
          )}
          {group.rooms.map(renderRoom)}
        </React.Fragment>
      ))}
    </div>
  );
}

export default MobileDayList;
