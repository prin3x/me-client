import {
  CaretLeftOutlined,
  CaretRightOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Badge, Button, Calendar, Col, Form, Row, Select } from "antd";
import moment from "moment";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { ReactElement, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "react-query";
import BookingMeetingHero from "../../components/booking/BookingMeetingHero";
import LayoutHOC from "../../layout/LayoutHOC";
import { ListQueryCalendarDTO } from "../../services/calendar/calendar.model";
import { _getAllFloors } from "../../services/floor/floor.service";
import {
  _getAllBookingEvents,
  _getRoomByFloor,
} from "../../services/meetingRoom/meeting-room.service";

const MeetingRoomCalendar = dynamic(
  () => import("../../components/booking/MeetingRoomCalendar"),
  {
    ssr: false,
  },
);

function monthInterval(date = moment()) {
  return {
    startDate: date.clone().startOf("month").format("YYYY-MM-DD"),
    endDate: date.clone().endOf("month").format("YYYY-MM-DD"),
  };
}

type BookingInterval = ReturnType<typeof monthInterval>;

function fetchMonthEvents(interval: BookingInterval) {
  const q: ListQueryCalendarDTO = {
    startDate: interval.startDate,
    endDate: interval.endDate,
  };
  return _getAllBookingEvents(q);
}

function BookingMeetingRoom(): ReactElement {
  const [selectDate, setSelectDate] = useState(moment().format("YYYY-MM-DD"));
  const floorMetaData = useQuery(["available floors"], () => _getAllFloors());
  const [floor, setFloor] = useState<string>("0");
  const router = useRouter();
  const [form] = Form.useForm();
  const [selectedRoomId, setSelectedRoomId] = useState<number>(0);
  const [bookingInterval, setBookingInterval] = useState(monthInterval);

  const roomsQuery = useQuery(["rooms", floor], () =>
    _getRoomByFloor(floor || "0"),
  );
  const rooms = roomsQuery.data ?? [];

  const queryClient = useQueryClient();
  const meetingEventsQuery = useQuery(
    ["meeting-events", bookingInterval],
    () => fetchMonthEvents(bookingInterval),
    // Keep showing the current month while the next one loads (no blank flash).
    { keepPreviousData: true },
  );

  // Preload the neighbouring months so month/day navigation feels instant.
  useEffect(() => {
    if (!meetingEventsQuery.isSuccess) return;
    const base = moment(bookingInterval.startDate);
    for (const offset of [-1, 1]) {
      const interval = monthInterval(base.clone().add(offset, "month"));
      queryClient.prefetchQuery(["meeting-events", interval], () =>
        fetchMonthEvents(interval),
      );
    }
  }, [bookingInterval, meetingEventsQuery.isSuccess, queryClient]);

  function onPanelChange(value, mode) {}

  function onSelect(date) {
    setSelectDate(date.format("YYYY-MM-DD"));
  }

  const selectFloor = (_floor) => {
    setFloor(_floor);
    form.setFieldsValue({ room: undefined });
  };

  const bookedDays = React.useMemo(() => {
    const days = new Set<string>();
    if (!meetingEventsQuery.data) return days;
    // Mark every day a booking covers (multi-day bookings too).
    for (const item of meetingEventsQuery.data) {
      if (!item?.start) continue;
      const day = moment(item.start).startOf("day");
      const last = moment(item.end || item.start);
      for (let i = 0; i < 62 && day.isBefore(last); i++) {
        days.add(day.format("YYYY-MM-DD"));
        day.add(1, "day");
      }
      days.add(moment(item.start).format("YYYY-MM-DD"));
    }
    return days;
  }, [meetingEventsQuery.data]);

  function dateCellRender(value) {
    if (!bookedDays.has(value.format("YYYY-MM-DD"))) return;
    return (
      <Badge
        status="success"
        style={{ position: "absolute", bottom: -16, left: 16 }}
      />
    );
  }

  const onSelectRoomId = (_values) => {
    setSelectedRoomId(_values);
  };

  function headerRender({ value, onChange }) {
    const current = value.clone();

    return (
      <div>
        <div
          className="border-2 rounded-xl text-center p-3 text-xl font-bold"
          style={{ borderColor: "#eee" }}
        >
          {moment(selectDate).format("DD MMMM yyyy")}
        </div>
        <Row gutter={8} justify="center" className="mt-4">
          <Col>
            <Row align="middle" gutter={35}>
              <Col>
                <div
                  className="h-12 cursor-pointer"
                  onClick={() => {
                    const newValue = value.clone().subtract(1, "month");
                    const setNewMettingInterval = monthInterval(newValue);
                    setBookingInterval(setNewMettingInterval);
                    onChange(newValue);
                  }}
                >
                  <CaretLeftOutlined style={{ fontSize: 16 }} />
                </div>
              </Col>
              <Col>
                <div className="text-lg font-bold uppercase">
                  {current.format("MMMM")}
                </div>
              </Col>
              <Col>
                <div
                  className="h-12 cursor-pointer"
                  onClick={() => {
                    const newValue = value.clone().add(1, "month");
                    const setNewMettingInterval = monthInterval(newValue);
                    setBookingInterval(setNewMettingInterval);
                    onChange(newValue);
                  }}
                >
                  <CaretRightOutlined style={{ fontSize: 16 }} />
                </div>
              </Col>
            </Row>
          </Col>
        </Row>
      </div>
    );
  }

  return (
    <LayoutHOC>
      <div className="meeting-room">
        <BookingMeetingHero />
        <Row className="container mx-auto pt-10">
          <Col span={24}>
            <div className="font-bold text-xl text-primary-color">
              List Meeting Room
            </div>
            <Row className="container mx-auto pt-10">
              <Col span={24}>
                <Row>
                  <Form form={form} className="flex flex-wrap w-full">
                    <Col xs={24} md={14}>
                      <Row>
                        <Form.Item name="floor">
                          <Select
                            style={{ width: 150 }}
                            size="large"
                            placeholder="Floor"
                            onChange={selectFloor}
                          >
                            {floorMetaData.isSuccess &&
                            floorMetaData.data.length > 0
                              ? floorMetaData.data.map((floor) => (
                                  <Select.Option
                                    key={floor.floor}
                                    value={floor.floor}
                                  >
                                    {floor.floor}
                                  </Select.Option>
                                ))
                              : null}
                          </Select>
                        </Form.Item>
                        <Col className="flex flex-col items-end">
                          <Form.Item name="room" initialValue={undefined}>
                            <Select
                              style={{ width: 350, maxWidth: "calc(100vw - 48px)" }}
                              className="md:ml-5"
                              placeholder="Room"
                              onChange={onSelectRoomId}
                            >
                              {rooms.length > 0
                                ? rooms.map((room) => (
                                    <Select.Option
                                      key={room.id}
                                      value={room.id}
                                    >
                                      {room.name}
                                    </Select.Option>
                                  ))
                                : null}
                            </Select>
                          </Form.Item>
                          <Button
                            size="large"
                            disabled={!selectedRoomId}
                            className="rounded-full ml-5"
                            style={{ borderRadius: "20px" }}
                            onClick={() =>
                              router.push(`/booking/${selectedRoomId}`)
                            }
                          >
                            View Room Detail
                          </Button>
                        </Col>
                      </Row>
                    </Col>
                    <Col xs={24} md={10} className="mt-6 md:-mt-20">
                      <Form.Item>
                        <Calendar
                          className="meeting-room-calendar"
                          onPanelChange={onPanelChange}
                          onSelect={onSelect}
                          fullscreen={false}
                          dateCellRender={dateCellRender}
                          headerRender={headerRender}
                          value={moment(selectDate)}
                        />
                      </Form.Item>
                    </Col>
                  </Form>
                </Row>
              </Col>
            </Row>
          </Col>
        </Row>
        <Row className="container mx-auto mt-6 md:-mt-20">
          <Col span={24}>
            <Row justify="start">
              <Link href={`/booking/make?date=${selectDate}`} passHref>
                <Button
                  size="large"
                  type="primary"
                  className="rounded-full"
                  style={{ borderRadius: "20px" }}
                >
                  <div className="flex items-center">
                    <PlusOutlined />
                    <span className="ml-2">Booking Room</span>
                  </div>
                </Button>
              </Link>
            </Row>
          </Col>
          <Col span={24} className="mt-20">
            <MeetingRoomCalendar
              setBookingInterval={setBookingInterval}
              rooms={rooms || []}
              selectDate={selectDate}
              setSelectDate={setSelectDate}
              meetingEventsQuery={meetingEventsQuery}
            />
          </Col>
        </Row>
      </div>
    </LayoutHOC>
  );
}

export default BookingMeetingRoom;
