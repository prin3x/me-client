import {
  Alert,
  Button,
  Col,
  Form,
  Input,
  message,
  Modal,
  Radio,
  Row,
  Select,
  Tag,
  TimePicker,
} from "antd";
import moment, { Moment } from "moment";
import { useRouter } from "next/router";
import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "react-query";
import {
  _checkBookingAvailability,
  _createBooking,
} from "../../services/meetingRoom/meeting-room.service";
import {
  apiErrorMessage,
  busyRoomIds,
  disabledTimeFor,
  floorLabel,
  groupRoomsByFloor,
  isPastSlot,
} from "./booking-utils";

export type QuickCreateSlot = {
  start: Date;
  end: Date;
  roomId: number;
};

type Props = {
  slot: QuickCreateSlot | null;
  rooms: any[];
  /** Bookings already loaded for the calendar (used to find free rooms). */
  events?: any[];
  onClose: () => void;
};

type Values = { startHour?: Moment; endHour?: Moment; roomId?: number };

/** Google-Calendar-style quick create for a slot picked on the calendar. */
function QuickCreateBookingModal({ slot, rooms, events, onClose }: Props) {
  const [form] = Form.useForm();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState<Values>({});
  const [conflict, setConflict] = useState<any>(null);

  const day = slot ? moment(slot.start) : moment();
  const at = (hour?: Moment) =>
    hour
      ? moment(
          `${day.format("YYYY-MM-DD")} ${moment(hour).format("HH:mm")}`,
          "YYYY-MM-DD HH:mm",
        )
      : undefined;
  const start = at(values.startHour);
  const end = at(values.endHour);
  const validRange = !!start && !!end && end.isAfter(start);

  useEffect(() => {
    if (!slot) return;
    setError(null);
    setConflict(null);
    form.resetFields();
    const initial = {
      title: "",
      description: "",
      type: "internal",
      roomId: slot.roomId,
      startHour: moment(slot.start),
      endHour: moment(slot.end),
    };
    form.setFieldsValue(initial);
    setValues(initial);
  }, [slot, form]);

  // Rooms already booked for the chosen time (from the calendar's data).
  const busy = useMemo(
    () => (validRange ? busyRoomIds(events, start!, end!) : new Set<number>()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, validRange, start?.valueOf(), end?.valueOf()],
  );
  const freeRooms = rooms.filter((r) => !busy.has(Number(r.id)));
  const multiFloor = new Set(rooms.map((r) => String(r.floor ?? ""))).size > 1;

  // Live check against the server for the selected room + time.
  useEffect(() => {
    setConflict(null);
    if (!slot || !validRange || !values.roomId) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      _checkBookingAvailability(
        start!.format("YYYY-MM-DD HH:mm"),
        end!.format("YYYY-MM-DD HH:mm"),
        values.roomId!,
      )
        .then((c) => !cancelled && setConflict(c || null))
        .catch(() => !cancelled && setConflict(null));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot, validRange, start?.valueOf(), end?.valueOf(), values.roomId]);

  const save = async () => {
    const v = await form.validateFields();
    if (conflict) return;
    setSaving(true);
    setError(null);
    try {
      await _createBooking({
        title: v.title.trim(),
        description: v.description || "",
        start: at(v.startHour)!.format("YYYY-MM-DD HH:mm"),
        end: at(v.endHour)!.format("YYYY-MM-DD HH:mm"),
        roomId: v.roomId,
        type: v.type,
      } as any);
      await queryClient.invalidateQueries("meeting-events");
      onClose();
      message.success("Booking created");
    } catch (e) {
      setError(apiErrorMessage(e, "Booking failed"));
    } finally {
      setSaving(false);
    }
  };

  const openFullForm = () => {
    const v = form.getFieldsValue();
    const room = rooms.find((r) => r.id === v.roomId);
    const query: Record<string, string> = { date: day.format("YYYY-MM-DD") };
    if (v.startHour) query.start = moment(v.startHour).format("HH:mm");
    if (v.endHour) query.end = moment(v.endHour).format("HH:mm");
    if (v.roomId) query.roomId = String(v.roomId);
    if (room?.floor != null) query.floor = String(room.floor);
    if (v.title) query.title = v.title;
    if (v.type) query.type = v.type;
    onClose();
    router.push({ pathname: "/booking/make/", query });
  };

  const timePicker = (
    <TimePicker
      format="HH:mm"
      minuteStep={30}
      disabledHours={() => disabledTimeFor(day).disabledHours()}
      disabledMinutes={(h) => disabledTimeFor(day).disabledMinutes(h)}
      hideDisabledOptions
      allowClear={false}
      style={{ width: "100%" }}
    />
  );

  return (
    <Modal
      visible={!!slot}
      title={`New booking · ${day.format("dddd D MMMM YYYY")}`}
      onCancel={onClose}
      footer={[
        <Button key="more" type="link" onClick={openFullForm}>
          More options
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Cancel
        </Button>,
        <Button
          key="save"
          type="primary"
          loading={saving}
          disabled={!!conflict}
          onClick={save}
        >
          Save
        </Button>,
      ]}
    >
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        onValuesChange={(_, all) => setValues(all)}
      >
        <Form.Item
          name="title"
          label="Meeting name"
          rules={[
            { required: true, whitespace: true, message: "Please add a name" },
          ]}
        >
          <Input
            autoFocus
            placeholder="Add a meeting name"
            onPressEnter={save}
          />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="startHour"
              label="Start"
              rules={[
                { required: true, message: "Start time" },
                () => ({
                  validator(_, value) {
                    const s = at(value);
                    return s && isPastSlot(s)
                      ? Promise.reject(new Error("That time has passed"))
                      : Promise.resolve();
                  },
                }),
              ]}
            >
              {timePicker}
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="endHour"
              label="End"
              dependencies={["startHour"]}
              rules={[
                { required: true, message: "End time" },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    const s = at(getFieldValue("startHour"));
                    const e = at(value);
                    return !s || !e || e.isAfter(s)
                      ? Promise.resolve()
                      : Promise.reject(new Error("Must be after start"));
                  },
                }),
              ]}
            >
              {timePicker}
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="roomId" label="Room" rules={[{ required: true }]}>
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="Select room"
            options={(() => {
              const option = (room) => {
                const isBusy = busy.has(Number(room.id));
                const name = `${room.name}${room.capacity ? ` (${room.capacity} คน)` : ""}`;
                return {
                  value: room.id,
                  label: isBusy ? `${name} · Busy` : name,
                  disabled: isBusy && room.id !== values.roomId,
                };
              };
              // Several floors: group the list under floor headings.
              return multiFloor
                ? groupRoomsByFloor(rooms).map((g) => ({
                    label: floorLabel(g.floor),
                    options: g.rooms.map(option),
                  }))
                : rooms.map(option);
            })()}
          />
        </Form.Item>
        {validRange && (
          <div style={{ marginTop: -12, marginBottom: 16 }}>
            <div style={{ fontSize: 16, color: "#666", marginBottom: 8 }}>
              {freeRooms.length
                ? `Free at ${start!.format("HH:mm")}–${end!.format("HH:mm")} (${freeRooms.length}):`
                : "No rooms are free at this time."}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {freeRooms.map((room) => {
                const selected = room.id === values.roomId;
                return (
                  <Tag
                    key={room.id}
                    color={selected ? "blue" : undefined}
                    style={{
                      cursor: "pointer",
                      marginRight: 0,
                      fontSize: 16,
                      lineHeight: "28px",
                      padding: "0 12px",
                    }}
                    onClick={() => {
                      form.setFieldsValue({ roomId: room.id });
                      setValues((v) => ({ ...v, roomId: room.id }));
                    }}
                  >
                    {multiFloor && (
                      <span style={{ opacity: 0.6 }}>
                        {floorLabel(room.floor)} ·{" "}
                      </span>
                    )}
                    {room.name}
                    {room.capacity ? ` · ${room.capacity}` : ""}
                  </Tag>
                );
              })}
            </div>
          </div>
        )}
        {conflict && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            message="This room is already booked"
            description={`${conflict.title || "Another booking"} · ${moment(conflict.start).format("HH:mm")}–${moment(conflict.end).format("HH:mm")}. Pick another room or time.`}
          />
        )}
        <Form.Item name="type" label="Type">
          <Radio.Group>
            <Radio.Button value="internal">Internal</Radio.Button>
            <Radio.Button value="external">External</Radio.Button>
          </Radio.Group>
        </Form.Item>
        <Form.Item name="description" label="Description">
          <Input.TextArea rows={2} placeholder="Optional" />
        </Form.Item>
        {error && <Alert type="error" showIcon message={error} />}
      </Form>
    </Modal>
  );
}

export default QuickCreateBookingModal;
