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
import scrollGridPlugin from "@fullcalendar/scrollgrid"; // wide room columns (dayMinWidth)
import "@fullcalendar/common/main.css";
import "@fullcalendar/daygrid/main.css"; // all-day row of the time grid uses daygrid styles
import "@fullcalendar/timegrid/main.css";
import moment from "moment";
import { FULL_CANLENDAR_LICENSE } from "../../config";
import { Button, Col, Grid, message, Popover, Row, Spin, Tooltip } from "antd";
import {
  FullscreenExitOutlined,
  FullscreenOutlined,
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
import MobileDayList from "./MobileDayList";
import CalendarLoading from "./CalendarLoading";
import RoomInfoCard, { roomDayStatus } from "./RoomInfoCard";
import {
  apiErrorMessage,
  currentSlotStart,
  floorLabel,
  isPastSlot,
  sortFloors,
} from "./booking-utils";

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
  const resource = event.getResources?.()[0];
  const room = resource
    ? `${resource.title} · ${floorLabel(resource.extendedProps?.floor)}`
    : undefined;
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
/** Plain-language marker on bookings you made (also used in the legend). */
const YouBadge = () => (
  <span className="booking-you-badge" title="You booked this">
    You
  </span>
);

function EventContent({ event, dragging }: { event: any; dragging: boolean }) {
  const { shortRange, isOwn } = event.extendedProps || {};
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
          {isOwn && <YouBadge />}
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
        {isOwn && <YouBadge />}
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
  roomsLoading = false,
  toolbarExtra = null,
}: any): ReactElement {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { userInfo } = useContext(UserContext);
  const calendarRef = useRef<any>(null);
  const [quickSlot, setQuickSlot] = useState<QuickCreateSlot | null>(null);
  const [dragging, setDragging] = useState(false);
  const screens = Grid.useBreakpoint();
  const isPhone = screens.md === false;
  // Full-window view (?view=full): the calendar fills the browser window.
  const fullView = !isPhone && router.query.view === "full";
  const setFullView = (on: boolean) => {
    const { view, ...rest } = router.query;
    router.replace(
      {
        pathname: router.pathname,
        query: on ? { ...rest, view: "full" } : rest,
      },
      undefined,
      { shallow: true, scroll: false },
    );
  };
  useEffect(() => {
    if (!fullView) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // only the calendar scrolls
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Let an open popup (e.g. new booking) close first.
      const popupOpen = Array.from(
        document.querySelectorAll<HTMLElement>(".ant-modal-wrap"),
      ).some((w) => w.style.display !== "none");
      if (!popupOpen) setFullView(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullView]);
  // Re-render every minute so the "past" shading and now-line keep up.
  const [now, setNow] = useState(() => moment());
  useEffect(() => {
    const timer = setInterval(() => setNow(moment()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const { data, isLoading, isSuccess, isFetching } = meetingEventsQuery;
  // First load (no rooms or bookings yet): placeholder instead of an empty
  // grid. Later background refreshes: a small "Updating…" pill after 300ms.
  const showSkeleton = roomsLoading || (isLoading && !data);
  const [showRefreshing, setShowRefreshing] = useState(false);
  useEffect(() => {
    if (!isFetching || showSkeleton) {
      setShowRefreshing(false);
      return;
    }
    const timer = setTimeout(() => setShowRefreshing(true), 300);
    return () => clearTimeout(timer);
  }, [isFetching, showSkeleton]);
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
        // Only the organiser can drag/resize, not multi-day or finished
        // bookings (the server is the real gatekeeper; this sets expectations).
        const isOwn =
          userInfo?.id != null &&
          Number(event.createdBy) === Number(userInfo.id);
        const canEdit = isOwn && !isMultiDay && moment(event.end).isAfter(now);
        coloredEvent.editable = canEdit; // move + resize
        coloredEvent.resourceEditable = canEdit; // move to another room
        coloredEvent.isOwn = isOwn;
        if (isOwn) coloredEvent.classNames = ["booking-own"];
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
  }, [data, userInfo?.id, now.format("YYYY-MM-DD HH:mm")]);

  // Grey out time that has already passed on the day being viewed.
  // Show the multi-day row only on days that have a multi-day booking.
  const hasMultiDayToday = useMemo(() => {
    const dayStart = moment(selectDate).startOf("day");
    const dayEnd = dayStart.clone().add(1, "day");
    return (data || []).some(
      (ev) =>
        !moment(ev.start).isSame(ev.end, "day") &&
        moment(ev.start).isBefore(dayEnd) &&
        moment(ev.end).isAfter(dayStart),
    );
  }, [data, selectDate]);

  const pastShade = useMemo(() => {
    const dayStart = moment(selectDate).startOf("day");
    const dayEnd = dayStart.clone().add(1, "day");
    const until = moment.min(currentSlotStart(now), dayEnd);
    if (!until.isAfter(dayStart)) return [];
    return [
      {
        id: "past-time",
        start: dayStart.toDate(),
        end: until.toDate(),
        display: "background",
        classNames: ["fc-past-slots"],
      },
    ];
  }, [selectDate, now.format("YYYY-MM-DD HH:mm")]);

  const isToday = moment(selectDate).isSame(now, "day");
  const goToday = () => setSelectDate(moment().format("YYYY-MM-DD"));

  /** Opens quick-create in a room at its next free time (phone list). */
  const bookRoom = (roomId: number) => {
    const day = moment(selectDate);
    let start = isToday
      ? moment.max(currentSlotStart(now), day.clone().hour(7).minute(0))
      : day.clone().hour(9).minute(0);
    const dayEnd = day.clone().hour(19).minute(0);
    const roomEvents = (data || []).filter(
      (ev) => Number(ev.roomId) === Number(roomId),
    );
    const isFree = (s, e) =>
      !roomEvents.some(
        (ev) => moment(ev.start).isBefore(e) && moment(ev.end).isAfter(s),
      );
    while (start.clone().add(30, "minutes").isSameOrBefore(dayEnd)) {
      const end1h = start.clone().add(1, "hour");
      const end30 = start.clone().add(30, "minutes");
      if (end1h.isSameOrBefore(dayEnd) && isFree(start, end1h)) {
        return setQuickSlot({
          start: start.toDate(),
          end: end1h.toDate(),
          roomId,
        });
      }
      if (isFree(start, end30)) {
        return setQuickSlot({
          start: start.toDate(),
          end: end30.toDate(),
          roomId,
        });
      }
      start = end30;
    }
    message.info("This room has no free time left on this day.");
  };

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

  // Works without the grid too (phone list); the grid follows selectDate.
  const shiftDay = (days: number) =>
    setSelectDate(moment(selectDate).add(days, "day").format("YYYY-MM-DD"));
  const onNextButtonClick = () => shiftDay(1);
  const onPrevButtonClick = () => shiftDay(-1);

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
    const { id, display } = clickInfo.event;
    // Ignore the "past time" shading (a background event, not a booking).
    if (!id || display === "background" || !/^\d+$/.test(String(id))) return;
    router.push(`/booking/make?id=${id}`);
  };

  useEffect(() => {
    getToSelectDay(selectDate);
  }, [selectDate]);

  // Full view: size the time rows so 07:00–19:00 fills the window exactly
  // (at least 17px a row; taller on bigger screens). Re-run on resize and
  // when the multi-day row shows or hides.
  useEffect(() => {
    const wrap = gridWrapRef.current;
    if (!fullView || !wrap) return;
    let frame = 0;
    const fit = () => {
      frame = 0;
      const header =
        wrap.querySelector<HTMLElement>(".fc-scrollgrid-section-header")
          ?.offsetHeight ?? 0;
      const firstBody = wrap.querySelector<HTMLElement>(
        ".fc-scrollgrid > tbody > .fc-scrollgrid-section-body:first-child",
      );
      const multiDay = firstBody?.offsetHeight ?? 0; // 0 when hidden
      const divider =
        wrap.querySelector<HTMLElement>(".fc-timegrid-divider")?.offsetHeight ??
        0;
      const rows =
        wrap.querySelectorAll(".fc-timegrid-slots tbody tr").length || 25;
      const available = wrap.clientHeight - header - multiDay - divider - 4;
      const slot = Math.max(17, Math.floor(available / rows));
      if (wrap.style.getPropertyValue("--slot-h") !== `${slot}px`) {
        wrap.style.setProperty("--slot-h", `${slot}px`);
        // Let FullCalendar re-measure slot positions for clicks and drags.
        calendarRef.current?.getApi().updateSize();
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(fit);
    };
    const resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(wrap);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      wrap.style.removeProperty("--slot-h");
    };
  }, [fullView, hasMultiDayToday, rooms]);

  // ‹ › buttons to page through rooms when they don't all fit.
  const gridWrapRef = useRef<HTMLDivElement>(null);
  const [roomScroll, setRoomScroll] = useState({ left: false, right: false });
  const [headerHeight, setHeaderHeight] = useState(36);
  /** The horizontally scrollable room area (the widest scroller). */
  const roomScroller = (): HTMLElement | undefined => {
    const all = Array.from(
      gridWrapRef.current?.querySelectorAll<HTMLElement>(".fc-scroller") ?? [],
    );
    return all
      .filter((el) => el.scrollWidth > el.clientWidth + 2)
      .sort(
        (a, b) =>
          b.scrollWidth - b.clientWidth - (a.scrollWidth - a.clientWidth),
      )[0];
  };
  useEffect(() => {
    const wrap = gridWrapRef.current;
    if (isPhone || !wrap) return;
    let el: HTMLElement | undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      const header = wrap.querySelector<HTMLElement>(
        ".fc-scrollgrid-section-header",
      );
      if (header?.offsetHeight) setHeaderHeight(header.offsetHeight);
      // Re-find the scroll area each time: FullCalendar may replace it, and
      // there is none when every room fits (then hide both buttons).
      const next = roomScroller();
      if (next !== el) {
        el?.removeEventListener("scroll", schedule);
        next?.addEventListener("scroll", schedule, { passive: true });
        el = next;
      }
      const left = !!el && el.scrollLeft > 2;
      const right = !!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setRoomScroll((prev) =>
        prev.left === left && prev.right === right ? prev : { left, right },
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    // Recheck whenever the calendar re-renders (floor switch, new day…).
    const observer = new MutationObserver(schedule);
    observer.observe(wrap, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      el?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPhone, fullView]);
  const scrollRooms = (dir: 1 | -1) => {
    const el = roomScroller();
    if (!el) return;
    const step = Math.max(240, Math.floor(el.clientWidth * 0.8));
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  // Drag to pan ("hand tool"): drag the room-name header sideways, or hold
  // Space and drag anywhere on the calendar (sideways + up/down). Plain
  // drags on the grid still create/move bookings.
  const [panMode, setPanMode] = useState<"" | "ready" | "panning">("");
  useEffect(() => {
    const wrap = gridWrapRef.current;
    if (isPhone || !wrap) return;
    let hovering = false;
    let spaceDown = false;
    let pan: null | {
      x: number;
      y: number;
      left: number;
      top: number;
      vertical: boolean;
      el: HTMLElement;
    } = null;

    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      const onHeader = !!target.closest(".fc-scrollgrid-section-header");
      if (!spaceDown && !onHeader) return; // let FullCalendar handle it
      if (target.closest(".room-scroll-btn")) return;
      const el = roomScroller();
      if (!el && !spaceDown) return;
      e.preventDefault();
      e.stopPropagation(); // don't start a selection / booking drag
      pan = {
        x: e.clientX,
        y: e.clientY,
        left: el?.scrollLeft ?? 0,
        top: window.scrollY,
        vertical: spaceDown,
        el: el as HTMLElement,
      };
      setPanMode("panning");
    };
    const onMove = (e: MouseEvent) => {
      if (!pan) return;
      if (pan.el) pan.el.scrollLeft = pan.left - (e.clientX - pan.x);
      if (pan.vertical)
        window.scrollTo(window.scrollX, pan.top - (e.clientY - pan.y));
    };
    const onUp = () => {
      if (!pan) return;
      pan = null;
      setPanMode(spaceDown && hovering ? "ready" : "");
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !hovering || isTyping(e.target)) return;
      e.preventDefault(); // don't scroll the page while over the calendar
      if (!spaceDown) {
        spaceDown = true;
        if (!pan) setPanMode("ready");
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      spaceDown = false;
      if (!pan) setPanMode("");
    };
    const onEnter = () => (hovering = true);
    const onLeave = () => {
      hovering = false;
      if (!pan) setPanMode("");
    };

    wrap.addEventListener("mousedown", onDown, true); // capture: before FC
    wrap.addEventListener("mouseenter", onEnter);
    wrap.addEventListener("mouseleave", onLeave);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      wrap.removeEventListener("mousedown", onDown, true);
      wrap.removeEventListener("mouseenter", onEnter);
      wrap.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPhone, fullView]);

  // Several floors on screen: tag each room with its floor, order rooms by
  // floor and draw a divider where a new floor starts.
  const floorsShown = useMemo(
    () =>
      sortFloors(
        Array.from(new Set<string>(rooms.map((r) => String(r.floor ?? "")))),
      ),
    [rooms],
  );
  const multiFloor = floorsShown.length > 1;
  const calendarResources = useMemo(() => {
    let prevFloor: string | null = null;
    return rooms.map((_room) => {
      const floor = String(_room.floor ?? "");
      const floorStart = prevFloor !== null && floor !== prevFloor;
      prevFloor = floor;
      return {
        id: String(_room.id),
        title: `${_room.name} (${_room.capacity} คน)`,
        order: _room.order,
        floor,
        floorRank: floorsShown.indexOf(floor),
        floorStart,
        name: _room.name,
        capacity: _room.capacity,
        description: _room.description,
        imageUrl: _room.imageUrl,
      };
    });
  }, [rooms, floorsShown]);
  // Column dividers between floors (header, multi-day row and time grid).
  const floorDividerCss = useMemo(
    () =>
      multiFloor
        ? calendarResources
            .filter((r) => r.floorStart && /^\d+$/.test(r.id))
            .map(
              (r) =>
                // One look everywhere: a 3px line just inside the column's left
                // edge (header cell, multi-day cell frame, time-grid column).
                `.booking-calendar .fc th.fc-col-header-cell[data-resource-id="${r.id}"]{background-image:linear-gradient(90deg,#1e3a8a 0,#1e3a8a 3px,transparent 3px) !important}` +
                `.booking-calendar .fc td.fc-daygrid-day[data-resource-id="${r.id}"] .fc-daygrid-day-frame{box-shadow:inset 3px 0 0 #1e3a8a}` +
                `.booking-calendar .fc td.fc-timegrid-col[data-resource-id="${r.id}"] .fc-timegrid-col-frame::after{content:"";position:absolute;top:0;bottom:0;left:0;width:3px;background:#1e3a8a;z-index:2;pointer-events:none}`,
            )
            .join("\n")
        : "",
    [calendarResources, multiFloor],
  );

  const calendar = (
    <div
      className={`booking-calendar${panMode ? ` pan-${panMode}` : ""}${hasMultiDayToday ? "" : " no-multiday"}${fullView ? " is-fullview" : ""}`}
    >
      <Row
        justify="space-between"
        align="middle"
        wrap={false}
        className={fullView ? "mb-2" : isPhone ? "my-5" : "my-10"}
      >
        <Col>
          <div
            onClick={onPrevButtonClick}
            className="cursor-pointer flex items-center text-slate-600 gap-5 text-sm"
          >
            <LeftOutlined style={{ fontSize: isPhone ? 18 : 24 }} />
            {!isPhone && "Previous Day"}
          </div>
        </Col>
        <Col>
          <div className="flex items-center gap-4 justify-center">
            <div
              className={isPhone ? "font-bold" : "text-xl font-bold"}
              style={isPhone ? { fontSize: 16 } : undefined}
            >
              {moment(selectDate).format(
                isPhone ? "ddd D MMM YYYY" : "dddd DD MMMM yyyy",
              )}
            </div>
            <Button
              size="small"
              shape="round"
              disabled={isToday}
              onClick={goToday}
            >
              Today
            </Button>
            {!isPhone && (
              <Button
                size="small"
                shape="round"
                type={fullView ? "primary" : "default"}
                icon={
                  fullView ? <FullscreenExitOutlined /> : <FullscreenOutlined />
                }
                onClick={() => setFullView(!fullView)}
                title={
                  fullView
                    ? "Close full view (Esc)"
                    : "Show the calendar full window"
                }
              >
                {fullView ? "Close" : "Full view"}
              </Button>
            )}
          </div>
        </Col>
        <Col>
          <div
            onClick={onNextButtonClick}
            className="cursor-pointer flex items-center text-slate-400 gap-5 text-sm"
          >
            {!isPhone && "Next Day"}
            <RightOutlined style={{ fontSize: isPhone ? 18 : 24 }} />
          </div>
        </Col>
      </Row>
      {isPhone && showSkeleton ? (
        <CalendarLoading />
      ) : isPhone ? (
        <MobileDayList
          day={selectDate}
          rooms={rooms}
          events={isSuccess ? data : []}
          userId={userInfo?.id}
          onOpen={(id) => router.push(`/booking/make?id=${id}`)}
          onBook={bookRoom}
        />
      ) : (
        <>
          {fullView && toolbarExtra && (
            <div className="booking-fullview-toolbar">{toolbarExtra}</div>
          )}
          <div
            ref={gridWrapRef}
            className="booking-calendar-grid"
            style={{ position: "relative" }}
          >
            {floorDividerCss && <style>{floorDividerCss}</style>}
            {showSkeleton && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  zIndex: 10,
                  background: "#fff",
                }}
              >
                <CalendarLoading />
              </div>
            )}
            {showRefreshing && (
              <div className="booking-refreshing" role="status">
                <Spin size="small" /> Updating…
              </div>
            )}
            <div
              // Zero-height sticky strip: the ‹ › buttons ride along with the
              // sticky room header while the page scrolls.
              style={{ position: "sticky", top: 0, height: 0, zIndex: 5 }}
            >
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: 96,
                  right: 0,
                  height: headerHeight,
                  pointerEvents: "none",
                }}
              >
                {roomScroll.left && (
                  <button
                    type="button"
                    aria-label="Previous rooms"
                    className="room-scroll-btn"
                    style={{ left: 4, pointerEvents: "auto" }}
                    onClick={() => scrollRooms(-1)}
                  >
                    <LeftOutlined />
                  </button>
                )}
                {roomScroll.right && (
                  <button
                    type="button"
                    aria-label="More rooms"
                    className="room-scroll-btn"
                    style={{ right: 4, pointerEvents: "auto" }}
                    onClick={() => scrollRooms(1)}
                  >
                    <RightOutlined />
                  </button>
                )}
              </div>
            </div>
            <FullCalendar
              ref={calendarRef}
              schedulerLicenseKey={FULL_CANLENDAR_LICENSE}
              plugins={[
                timeGridPlugin,
                interactionPlugin,
                resourceTimeGridPlugin,
                scrollGridPlugin,
              ]}
              eventClick={handleEventClick}
              headerToolbar={false}
              initialView="resourceTimeGridDay"
              themeSystem="standard"
              resources={calendarResources}
              editable={false} // per booking: only your own (see `events`)
              eventOverlap={false}
              eventAllow={(dropInfo: any, dragged: any) => {
                if (dropInfo.allDay) return false;
                // Resizing a running booking keeps its (past) start: only the end
                // has to be in the future. Moves can't start in the past.
                const isResize =
                  dragged?.start &&
                  dropInfo.start.getTime() === dragged.start.getTime();
                return isResize
                  ? dropInfo.end > currentSlotStart(now).toDate()
                  : !isPastSlot(dropInfo.start, now);
              }}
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
                !selectInfo.allDay && !isPastSlot(selectInfo.start, now)
              }
              select={handleSelect}
              dayMaxEvents
              resourceAreaWidth={10}
              resourceOrder="floorRank,order"
              resourceLabelContent={({ resource }: any) => {
                const p = resource.extendedProps || {};
                const head = (
                  <div className="booking-room-head" tabIndex={0}>
                    {multiFloor && (
                      <span className="booking-room-floor">
                        {floorLabel(p.floor)}
                      </span>
                    )}
                    <span className="booking-room-name">{p.name}</span>
                    <span className="booking-room-cap">{p.capacity} คน</span>
                  </div>
                );
                // Room info on hover/focus; not while panning or dragging.
                if (panMode === "panning" || dragging) return head;
                return (
                  <Popover
                    placement="bottom"
                    trigger={["hover", "focus"]}
                    mouseEnterDelay={0.35}
                    overlayClassName="booking-room-popover"
                    destroyTooltipOnHide
                    content={
                      <RoomInfoCard
                        room={{
                          id: resource.id,
                          name: p.name,
                          capacity: p.capacity,
                          floor: p.floor,
                          description: p.description,
                          imageUrl: p.imageUrl,
                        }}
                        status={roomDayStatus(
                          resource.id,
                          data,
                          selectDate,
                          now,
                        )}
                      />
                    }
                  >
                    {head}
                  </Popover>
                );
              }}
              slotMaxTime={"19:00:01"}
              slotMinTime={"07:00:00"}
              weekends
              // Always rendered (toggling it live crashes FullCalendar's
              // scroll grid); hidden with CSS on days without multi-day bookings.
              allDaySlot
              allDayContent={() => (
                <div className="booking-multiday-label">
                  Multi-day
                  <br />
                  bookings
                </div>
              )}
              locale={"en"}
              events={isSuccess ? [...events, ...pastShade] : pastShade}
              nowIndicator
              dayMinWidth={120}
              // Page view: grow to fit all time slots and let the page scroll.
              // Full view: fill the window; rows stretch, and the calendar
              // scrolls inside if the window is short.
              stickyFooterScrollbar={!fullView}
              height={fullView ? "100%" : "auto"}
              expandRows={fullView}
              stickyHeaderDates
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
              eventContent={({ event }: any) =>
                // The "past time" shading is a background event: no label.
                event.display === "background" ? (
                  <></>
                ) : (
                  <EventContent event={event} dragging={dragging} />
                )
              }
            />
          </div>
        </>
      )}
      <QuickCreateBookingModal
        slot={quickSlot}
        rooms={rooms}
        events={data}
        onClose={closeQuickCreate}
      />
      <div className="booking-legend mt-3">
        <div className="booking-legend-item">
          <div
            className="rounded-2xl text-center p-2 font-bold w-24 h-8 leading-4"
            style={{ backgroundColor: "#5B97F5" }}
          >
            Internal
          </div>
        </div>
        <div className="booking-legend-item">
          <div
            className="rounded-2xl text-center p-2 font-bold w-24 h-8 leading-4"
            style={{ backgroundColor: "#F7AB50" }}
          >
            External
          </div>
        </div>
        <div className="booking-legend-item">
          <div className="booking-legend-sample booking-own">
            <YouBadge />
            Team sync
          </div>
          <span>
            <b>= your booking.</b>{" "}
            {isPhone
              ? "Tap it to edit."
              : "Drag to move it, or drag its bottom edge to change the time."}
          </span>
        </div>
        {!isPhone && (
          <div className="booking-legend-item">
            <div className="booking-legend-swatch fc-past-slots-swatch" />
            <span>Time that has passed</span>
          </div>
        )}
        {!isPhone && (roomScroll.left || roomScroll.right) && (
          <div className="booking-legend-item">
            <span aria-hidden style={{ fontSize: 18 }}>
              ✋
            </span>
            <span>
              <b>More rooms →</b> drag the room names, or hold{" "}
              <kbd className="booking-kbd">Space</kbd> and drag the calendar.
            </span>
          </div>
        )}
      </div>
    </div>
  );

  // Full view: the same calendar in a layer that covers the whole window.
  return fullView ? (
    <div
      className="booking-fullview"
      role="dialog"
      aria-modal="true"
      aria-label="Meeting room calendar, full view"
    >
      {calendar}
    </div>
  ) : (
    calendar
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
