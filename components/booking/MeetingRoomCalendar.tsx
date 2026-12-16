import React, {
  ReactElement,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
// Calendar
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import resourceTimeGridPlugin from "@fullcalendar/resource-timegrid";
import "@fullcalendar/common/main.css";
import "@fullcalendar/daygrid/main.css"; // all-day row of the time grid uses daygrid styles
import "@fullcalendar/timegrid/main.css";
import moment from "moment";
import { FULL_CANLENDAR_LICENSE } from "../../config";
import { Col, message, Row, Spin, Tooltip } from "antd";
import {
  LeftOutlined,
  LoadingOutlined,
  RightOutlined,
} from "@ant-design/icons";
import { useRouter } from "next/router";
import { useQueryClient } from "react-query";
import { UserContext } from "../../context/UserContext";
import {
  _getBookingEventById,
  _updateMeetingEvent,
} from "../../services/meetingRoom/meeting-room.service";
import QuickCreateBookingModal, {
  QuickCreateSlot,
} from "./QuickCreateBookingModal";

// import "moment/locale/th"; // without this line it didn't work
// moment.locale("th");

const colorsMap = [
  { color: "primary", type: "internal" },
  { color: "secondary", type: "external" },
];

const themeValues = {
  primary: "#5B97F5",
  secondary: "#F7AB50",
};

const toApiDateTime = (d: Date) => moment(d).format("YYYY-MM-DD HH:mm");
const DAY_END = "19:00"; // matches slotMaxTime and the form's allowed hours

function apiErrorMessage(e: any, fallback: string) {
  const apiMessage = e?.response?.data?.message || e?.response?.data?.error;
  const text = Array.isArray(apiMessage)
    ? apiMessage.join(", ")
    : apiMessage || fallback;
  return String(text).includes("Duplicated Booking")
    ? "That room is already booked at that time."
    : text;
}

/** Treat empty values and the literal strings "undefined"/"null" as missing. */
function cleanText(value?: string | null): string {
  const text = (value ?? "").trim();
  return text === "undefined" || text === "null" ? "" : text;
}

/** Compact multi-day label: "17–19 Dec", "30 Dec – 2 Jan", "30 Dec 26 – 2 Jan 27". */
function shortDayRange(start: string, end: string): string {
  const s = moment(start);
  const e = moment(end);
  if (s.isSame(e, "month")) return `${s.format("D")}–${e.format("D MMM")}`;
  if (s.isSame(e, "year")) return `${s.format("D MMM")} – ${e.format("D MMM")}`;
  return `${s.format("D MMM YY")} – ${e.format("D MMM YY")}`;
}

const clampLines = (lines: number): React.CSSProperties => ({
  display: "-webkit-box",
  WebkitLineClamp: lines,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  wordBreak: "break-word",
});

/** Rich hover card: full title, time, room, organiser, type and a hint. */
function EventTooltip({ event, live }: { event: any; live: string }) {
  const { timeRange, byLine, type } = event.extendedProps || {};
  const room = event.getResources?.()[0]?.title;
  const hint = event.allDay
    ? "Click to view"
    : event.startEditable || event.durationEditable
      ? "Drag to move · drag the bottom edge to resize"
      : "Click to view";
  return (
    <div style={{ fontSize: 13, lineHeight: 1.45, maxWidth: 260 }}>
      <div style={{ fontWeight: 700, fontSize: 14, wordBreak: "break-word" }}>
        {event.title}
      </div>
      <div>{event.allDay ? timeRange : live}</div>
      {room && <div>{room}</div>}
      {byLine && <div>{byLine}</div>}
      {type && (
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              background: event.backgroundColor || event.borderColor,
              display: "inline-block",
            }}
          />
          {type === "external" ? "External" : "Internal"}
        </div>
      )}
      <div style={{ marginTop: 4, opacity: 0.7, fontSize: 12 }}>{hint}</div>
    </div>
  );
}

/**
 * Event box content. Room columns are narrow (~56px) and 30 min is ~26px
 * tall, so show only what fits for the booking's length; the full details
 * are in the hover tooltip (hidden while dragging).
 */
function EventContent({ event, dragging }: { event: any; dragging: boolean }) {
  const { shortRange } = event.extendedProps || {};
  // Computed from the live event so it's right immediately after a drag.
  const live =
    event.start && event.end
      ? `${moment(event.start).format("HH:mm")} – ${moment(event.end).format("HH:mm")}`
      : "";

  const withTooltip = (node: React.ReactElement) =>
    dragging ? (
      node
    ) : (
      <Tooltip
        title={<EventTooltip event={event} live={live} />}
        placement="right"
        mouseEnterDelay={0.15}
        overlayStyle={{ maxWidth: 300 }}
      >
        {node}
      </Tooltip>
    );

  if (event.allDay) {
    return withTooltip(
      <div style={{ padding: "1px 3px", lineHeight: 1.25 }}>
        <div style={{ ...clampLines(1), fontWeight: "bold", fontSize: 12 }}>
          {event.title}
        </div>
        {shortRange && (
          <div style={{ ...clampLines(1), fontSize: 11 }}>{shortRange}</div>
        )}
      </div>,
    );
  }

  const { byLine } = event.extendedProps || {};
  const minutes =
    event.start && event.end
      ? (event.end.getTime() - event.start.getTime()) / 60000
      : 30;
  const titleLines = minutes < 90 ? 1 : minutes < 120 ? 2 : 3;
  const showTime = minutes >= 45;
  const showBy = minutes >= 120;

  return withTooltip(
    <div
      style={{
        height: "100%",
        overflow: "hidden",
        padding: "1px 2px",
        textAlign: "center",
        lineHeight: 1.25,
      }}
    >
      <div
        style={{ ...clampLines(titleLines), fontWeight: "bold", fontSize: 12 }}
      >
        {event.title}
      </div>
      {showTime && live && <div style={{ fontSize: 11 }}>{live}</div>}
      {showBy && byLine && (
        <div style={{ ...clampLines(2), fontSize: 11, marginTop: 2 }}>
          {byLine}
        </div>
      )}
    </div>,
  );
}

function MeetingRoomCalendar({
  rooms,
  selectDate,
  meetingEventsQuery,
  setSelectDate,
  setBookingInterval,
}): ReactElement {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { userInfo } = useContext(UserContext);
  const calendarRef = useRef<any>(null);
  const [quickSlot, setQuickSlot] = useState<QuickCreateSlot | null>(null);
  const [dragging, setDragging] = useState(false);
  const { data, isLoading, isSuccess } = meetingEventsQuery;
  const events = useMemo(() => {
    if (!data) return [];
    return data.map((event) => {
      const coloredEvent = { ...event };
      if (event.roomId) {
        coloredEvent.start = event.start;
        coloredEvent.end = event.end;
        coloredEvent.resourceIds = [String(event.roomId)];
        const startLabel = moment(event.start).format("DD MMM YY HH:mm");
        const endLabel = moment(event.end).format("DD MMM YY HH:mm");
        const isMultiDay = !moment(event.start).isSame(event.end, "day");
        const timeRange = isMultiDay
          ? `${startLabel} – ${endLabel}`
          : `${moment(event.start).format("HH:mm")} – ${moment(event.end).format("HH:mm")}`;
        const staffName =
          cleanText(event.staffContactDetail?.nameTH) || "Unknown";
        const staffPosition = cleanText(event.staffContactDetail?.position);
        // Rendered as plain text in eventContent (never as HTML).
        coloredEvent.timeRange = timeRange;
        coloredEvent.byLine = `By ${staffName} ${staffPosition}`.trim();
        if (isMultiDay) {
          coloredEvent.allDay = true;
          coloredEvent.shortRange = shortDayRange(event.start, event.end);
        }
        // Only the organiser can drag/resize, and not multi-day bookings
        // (the server is the real gatekeeper; this just sets expectations).
        const canEdit =
          !isMultiDay &&
          userInfo?.id != null &&
          Number(event.createdBy) === Number(userInfo.id);
        coloredEvent.editable = canEdit; // move + resize
        coloredEvent.resourceEditable = canEdit; // move to another room
      }
      if (event.type) {
        const foundColor = colorsMap.find(
          (x) => (x as any).type === event.type,
        );
        if (foundColor) {
          coloredEvent.color = (themeValues as any)[foundColor.color];
        }
      }

      return coloredEvent;
    });
  }, [data, userInfo?.id]);

  const isBookableDay = (d: Date) => !moment(d).isBefore(moment(), "day");

  /** A plain click selects one 30-min slot; like Google Calendar, start with
   * 1 hour when the next half hour in that room is free. */
  const withDefaultLength = (start: Date, end: Date, roomId: string) => {
    const s = moment(start);
    const e = moment(end);
    if (e.diff(s, "minutes") !== 30) return { start, end };
    const extended = e.clone().add(30, "minutes");
    if (extended.format("HH:mm") > DAY_END) return { start, end };
    const busy = (data || []).some(
      (ev) =>
        String(ev.roomId) === roomId &&
        moment(ev.start).isBefore(extended) &&
        moment(ev.end).isAfter(e),
    );
    return busy ? { start, end } : { start, end: extended.toDate() };
  };

  const handleSelect = (info: any) => {
    const roomId = info.resource?.id;
    if (!roomId) return;
    const { start, end } = withDefaultLength(info.start, info.end, roomId);
    setQuickSlot({ start, end, roomId: Number(roomId) });
  };

  const closeQuickCreate = () => {
    setQuickSlot(null);
    calendarRef.current?.getApi().unselect();
  };

  const saveTimes = async (
    id: string,
    start: Date,
    end: Date,
    roomId: number,
  ) => {
    // Load the full booking so title/description/type are preserved
    // (the calendar list doesn't carry the description).
    const current = await _getBookingEventById(Number(id));
    if (!current?.isOwner) {
      throw {
        response: {
          data: { message: "You can only change your own bookings." },
        },
      };
    }
    await _updateMeetingEvent(id, {
      title: current.title,
      description: current.description ?? "",
      type: current.type,
      start: toApiDateTime(start),
      end: toApiDateTime(end),
      roomId,
    } as any);
  };

  /** Drag (move, incl. to another room) or resize: save, offer Undo. */
  const handleEventChange = async (info: any) => {
    const { event, oldEvent, revert } = info;
    const oldRoomId = Number(
      info.oldResource?.id ??
        oldEvent.getResources?.()[0]?.id ??
        event.getResources()[0]?.id,
    );
    const newRoomId = Number(
      info.newResource?.id ?? event.getResources()[0]?.id,
    );
    const key = `booking-change-${event.id}`;
    message.loading({ content: "Saving…", key, duration: 0 });
    try {
      await saveTimes(event.id, event.start, event.end, newRoomId);
      await queryClient.invalidateQueries("meeting-events");
      const undo = async () => {
        message.loading({ content: "Undoing…", key, duration: 0 });
        try {
          await saveTimes(event.id, oldEvent.start, oldEvent.end, oldRoomId);
          await queryClient.invalidateQueries("meeting-events");
          message.success({ content: "Change undone", key });
        } catch (e) {
          message.error({ content: apiErrorMessage(e, "Could not undo"), key });
        }
      };
      const what =
        newRoomId !== oldRoomId
          ? "Booking moved to another room"
          : info.type === "eventResize" || !info.delta
            ? "Booking updated"
            : "Booking moved";
      message.success({
        key,
        duration: 10,
        content: (
          <span>
            {what} · {moment(event.start).format("HH:mm")}–
            {moment(event.end).format("HH:mm")}{" "}
            <a onClick={undo} style={{ marginLeft: 8, fontWeight: 600 }}>
              Undo
            </a>
          </span>
        ),
      });
    } catch (e) {
      revert();
      message.error({
        content: apiErrorMessage(e, "Could not save the change"),
        key,
      });
    }
  };

  const onNextButtonClick = () => {
    const calendarApi = calendarRef.current.getApi();
    calendarApi.next();
    setSelectDate(
      moment(calendarRef?.current?.getApi().getDate()).format("YYYY-MM-DD"),
    );
  };

  const onPrevButtonClick = () => {
    const calendarApi = calendarRef.current.getApi();
    calendarApi.prev();
    setSelectDate(
      moment(calendarRef?.current?.getApi().getDate()).format("YYYY-MM-DD"),
    );
  };

  useEffect(() => {
    const selected = moment(selectDate);

    setBookingInterval({
      startDate: selected.clone().startOf("month").format("YYYY-MM-DD"),
      endDate: selected.clone().endOf("month").format("YYYY-MM-DD"),
    });
  }, [selectDate, setBookingInterval]);

  const getToSelectDay = (date: string) => {
    if (calendarRef.current) {
      calendarRef.current.getApi().gotoDate(date);
    }
  };

  const handleEventClick = (clickInfo: any) => {
    const { id } = clickInfo.event;
    if (id) router.push(`/booking/make?id=${id}`);
  };

  useEffect(() => {
    getToSelectDay(selectDate);
  }, [selectDate]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const els = (window as any).document.querySelectorAll(
      ".fc-col-header-cell-cushion",
    );

    for (let i of els) {
      i.innerHTML = i.firstChild.nodeValue;
    }
  }, [window]);

  const calendarResources = useMemo(
    () =>
      rooms.map((_room) => ({
        id: String(_room.id),
        title: `${_room.name} (${_room.capacity} คน)`,
        order: _room.order,
      })),
    [rooms],
  );

  if (isLoading && !window)
    return (
      <div className="h-screen w-screen flex justify-center items-center">
        <Spin indicator={<LoadingOutlined style={{ fontSize: 36 }} spin />} />
      </div>
    );

  return (
    <div>
      <Row justify="space-between" className="my-10">
        <Col>
          <div
            onClick={onPrevButtonClick}
            className="cursor-pointer flex items-center text-slate-600 gap-5 text-sm"
          >
            <LeftOutlined style={{ fontSize: 24 }} />
            Previous Day
          </div>
        </Col>
        <Col>
          <div className="text-xl font-bold">
            {moment(selectDate).format("dddd DD MMMM yyyy")}
          </div>
        </Col>
        <Col>
          <div
            onClick={onNextButtonClick}
            className="cursor-pointer flex items-center text-slate-400 gap-5 text-sm"
          >
            Next Day
            <RightOutlined style={{ fontSize: 24 }} />
          </div>
        </Col>
      </Row>
      <FullCalendar
        ref={calendarRef}
        schedulerLicenseKey={FULL_CANLENDAR_LICENSE}
        plugins={[timeGridPlugin, interactionPlugin, resourceTimeGridPlugin]}
        eventClick={handleEventClick}
        headerToolbar={false}
        initialView="resourceTimeGridDay"
        themeSystem="standard"
        resources={calendarResources}
        editable={false} // per booking: only your own (see `events`)
        eventOverlap={false}
        eventAllow={(dropInfo: any) =>
          !dropInfo.allDay && isBookableDay(dropInfo.start)
        }
        eventDragStart={() => setDragging(true)}
        eventDragStop={() => setDragging(false)}
        eventResizeStart={() => setDragging(true)}
        eventResizeStop={() => setDragging(false)}
        eventDrop={handleEventChange}
        eventResize={(info: any) =>
          handleEventChange({ ...info, type: "eventResize" })
        }
        selectable
        selectMirror
        selectOverlap={false}
        selectAllow={(selectInfo: any) =>
          !selectInfo.allDay && isBookableDay(selectInfo.start)
        }
        select={handleSelect}
        dayMaxEvents
        resourceAreaWidth={10}
        resourceOrder="order"
        slotMaxTime={"19:00:01"}
        slotMinTime={"07:00:00"}
        weekends
        allDaySlot={true}
        allDayText="Multi-day"
        locale={"en"}
        events={isSuccess ? events : []}
        eventTimeFormat={{
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }}
        slotLabelInterval={{ minutes: 30 }}
        slotLabelFormat={{
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }}
        eventContent={({ event }: any) => (
          <EventContent event={event} dragging={dragging} />
        )}
      />
      <QuickCreateBookingModal
        slot={quickSlot}
        rooms={rooms}
        onClose={closeQuickCreate}
      />
      <Row className="mt-3">
        <div
          className="rounded-2xl text-center p-2 font-bold w-24 h-8 leading-4"
          style={{ backgroundColor: "#5B97F5" }}
        >
          Internal
        </div>
        <div
          className="rounded-2xl text-center p-2 font-bold w-24 h-8 leading-4 ml-3"
          style={{ backgroundColor: "#F7AB50" }}
        >
          External
        </div>
      </Row>
    </div>
  );
}

// {
//   id: '1',
//   resourceIds: ['a'],
//   title: 'Meeting',
//   start: '2022-01-28',
//   end: '2022-01-29',
// },

export default MeetingRoomCalendar;
