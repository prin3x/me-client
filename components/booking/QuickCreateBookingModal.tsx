import {
  Alert,
  Button,
  Form,
  Input,
  message,
  Modal,
  Radio,
  Select,
  TimePicker,
} from "antd";
import moment, { Moment } from "moment";
import { useRouter } from "next/router";
import React, { useEffect, useState } from "react";
import { useQueryClient } from "react-query";
import { _createBooking } from "../../services/meetingRoom/meeting-room.service";

export type QuickCreateSlot = {
  start: Date;
  end: Date;
  roomId: number;
};

type Props = {
  slot: QuickCreateSlot | null;
  rooms: any[];
  onClose: () => void;
};

const DISABLED_HOURS = [0, 1, 2, 3, 4, 5, 6, 20, 21, 22, 23];

function apiErrorMessage(e: any, fallback: string) {
  const apiMessage = e?.response?.data?.message || e?.response?.data?.error;
  const text = Array.isArray(apiMessage)
    ? apiMessage.join(", ")
    : apiMessage || fallback;
  return String(text).includes("Duplicated Booking")
    ? "This room is already booked for the selected time. Please choose another room or time."
    : text;
}

/** Google-Calendar-style quick create for a slot picked on the calendar. */
function QuickCreateBookingModal({ slot, rooms, onClose }: Props) {
  const [form] = Form.useForm();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slot) return;
    setError(null);
    form.resetFields();
    form.setFieldsValue({
      title: "",
      description: "",
      type: "internal",
      roomId: slot.roomId,
      startHour: moment(slot.start),
      endHour: moment(slot.end),
    });
  }, [slot, form]);

  const day = slot ? moment(slot.start) : moment();

  const toDateTime = (hour: Moment) =>
    `${day.format("YYYY-MM-DD")} ${moment(hour).format("HH:mm")}`;

  const save = async () => {
    const values = await form.validateFields();
    setSaving(true);
    setError(null);
    try {
      await _createBooking({
        title: values.title.trim(),
        description: values.description || "",
        start: toDateTime(values.startHour),
        end: toDateTime(values.endHour),
        roomId: values.roomId,
        type: values.type,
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
    const values = form.getFieldsValue();
    const room = rooms.find((r) => r.id === values.roomId);
    const query: Record<string, string> = {
      date: day.format("YYYY-MM-DD"),
    };
    if (values.startHour)
      query.start = moment(values.startHour).format("HH:mm");
    if (values.endHour) query.end = moment(values.endHour).format("HH:mm");
    if (values.roomId) query.roomId = String(values.roomId);
    if (room?.floor != null) query.floor = String(room.floor);
    if (values.title) query.title = values.title;
    if (values.type) query.type = values.type;
    onClose();
    router.push({ pathname: "/booking/make/", query });
  };

  return (
    <Modal
      visible={!!slot}
      title={`New booking · ${day.format("dddd D MMMM YYYY")}`}
      onCancel={onClose}
      destroyOnClose={false}
      footer={[
        <Button key="more" type="link" onClick={openFullForm}>
          More options
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Cancel
        </Button>,
        <Button key="save" type="primary" loading={saving} onClick={save}>
          Save
        </Button>,
      ]}
    >
      <Form form={form} layout="vertical" requiredMark={false}>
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
        <Form.Item name="roomId" label="Room" rules={[{ required: true }]}>
          <Select
            showSearch
            optionFilterProp="children"
            placeholder="Select room"
          >
            {rooms.map((room) => (
              <Select.Option key={room.id} value={room.id}>
                {room.name}
                {room.capacity ? ` (${room.capacity} คน)` : ""}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
        <div style={{ display: "flex", gap: 12 }}>
          <Form.Item
            name="startHour"
            label="Start"
            rules={[{ required: true, message: "Start time" }]}
          >
            <TimePicker
              format="HH:mm"
              minuteStep={30}
              disabledHours={() => DISABLED_HOURS}
              hideDisabledOptions
              allowClear={false}
            />
          </Form.Item>
          <Form.Item
            name="endHour"
            label="End"
            dependencies={["startHour"]}
            rules={[
              { required: true, message: "End time" },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  const start = getFieldValue("startHour");
                  if (!value || !start) return Promise.resolve();
                  return moment(value).format("HH:mm") >
                    moment(start).format("HH:mm")
                    ? Promise.resolve()
                    : Promise.reject(new Error("Must be after start"));
                },
              }),
            ]}
          >
            <TimePicker
              format="HH:mm"
              minuteStep={30}
              disabledHours={() => DISABLED_HOURS}
              hideDisabledOptions
              allowClear={false}
            />
          </Form.Item>
        </div>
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
