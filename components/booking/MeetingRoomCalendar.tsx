import React, { ReactElement, useEffect, useMemo, useRef } from "react";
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
import { Col, Row, Spin } from "antd";
import {
  LeftOutlined,
  LoadingOutlined,
  RightOutlined,
} from "@ant-design/icons";
import { useRouter } from "next/router";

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

/**
 * Event box content. Room columns are narrow (~56px) and 30 min is ~26px
 * tall, so show only what fits for the booking's length; the full details
 * are always available on hover.
 */
function EventContent({ event }: { event: any }) {
  const { timeRange, byLine, shortRange } = event.extendedProps || {};
  const tooltip = [event.title, timeRange, byLine].filter(Boolean).join("\n");

  if (event.allDay) {
    return (
      <div title={tooltip} style={{ padding: "1px 3px", lineHeight: 1.25 }}>
        <div style={{ ...clampLines(1), fontWeight: "bold", fontSize: 12 }}>
          {event.title}
        </div>
        {shortRange && (
          <div style={{ ...clampLines(1), fontSize: 11 }}>{shortRange}</div>
        )}
      </div>
    );
  }

  const minutes =
    event.start && event.end
      ? (event.end.getTime() - event.start.getTime()) / 60000
      : 30;
  const titleLines = minutes < 90 ? 1 : minutes < 120 ? 2 : 3;
  const showTime = minutes >= 45;
  const showBy = minutes >= 120;

  return (
    <div
      title={tooltip}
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
      {showTime && timeRange && <div style={{ fontSize: 11 }}>{timeRange}</div>}
      {showBy && byLine && (
        <div style={{ ...clampLines(2), fontSize: 11, marginTop: 2 }}>
          {byLine}
        </div>
      )}
    </div>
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
  const calendarRef = useRef<any>(null);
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
  }, [data]);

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
        editable
        selectable
        selectMirror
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
        eventContent={({ event }: any) => <EventContent event={event} />}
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
