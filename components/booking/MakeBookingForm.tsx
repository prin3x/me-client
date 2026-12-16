import { Alert, Button, Col, DatePicker, Form, Input, Row, Select } from "antd";
import moment from "moment";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "react-query";
import { _getAllFloors } from "../../services/floor/floor.service";
import { disabledTimeFor, isPastSlot } from "./booking-utils";
import { EMakeStatus } from "../../services/meetingRoom/meeting-room.model";
import {
  _checkBookingAvailability,
  _getRoomByFloor,
} from "../../services/meetingRoom/meeting-room.service";

type Props = {
  submitRoomBooking: () => void;
  updateRoomBooking: () => Promise<void>;
  removeRoomBooking: () => Promise<void>;
  makeStatus: EMakeStatus;
  form: any;
  /** Floor of the booking being viewed/edited, so its room list loads. */
  initialFloor?: string;
  /** Bumped by the page after it fills the form programmatically. */
  formVersion?: number;
};

function MakeBookingForm({
  submitRoomBooking,
  updateRoomBooking,
  removeRoomBooking,
  form,
  makeStatus,
  initialFloor,
  formVersion,
}: Props) {
  const floorMetaData = useQuery(["available floors"], () => _getAllFloors());
  const [formValues, setFormValues] = useState<any>({});
  const [hourDiff, setHourDiff] = useState(0);
  const [floor, setFloor] = useState<string>("0");
  const [slotConflict, setSlotConflict] = useState<any>(null);
  // New bookings: only rooms that are open for booking. Viewing/editing an
  // existing booking keeps its room listed even if it was disabled since.
  const enabledOnly = makeStatus === EMakeStatus.MAKE;
  const roomsQuery = useQuery(
    ["rooms", floor, enabledOnly ? "enabled" : "all"],
    () => _getRoomByFloor(floor, { enabledOnly }),
    { enabled: floor !== "0" },
  );
  const rooms = roomsQuery.data ?? [];

  function defaultDisabledDate(current) {
    return current < moment().subtract(23, "h");
  }
  const onFieldChange = (_formValues) => setFormValues(_formValues);

  /** Hours between the start and end pickers (0 if either is missing). */
  function hoursBetween(start, end) {
    if (!start || !end) return 0;
    const diff = moment(end).diff(moment(start), "minutes") / 60;
    return isNaN(diff) ? 0 : diff;
  }

  // Out-of-hours times always; on today, also the half hours already gone.
  const disabledTime = (current) => disabledTimeFor(current);

  // Start value when its picker opened, to keep the booking's length.
  const startBeforeEdit = useRef<any>(null);

  /** Like Google Calendar: moving the start keeps the booking's length. */
  const onValuesChange = (changed, all) => {
    if (changed.start && makeStatus !== EMakeStatus.READ) {
      const prevStart = startBeforeEdit.current;
      const prevEnd = form.getFieldValue("end");
      const prevLength =
        prevStart && prevEnd
          ? moment(prevEnd).diff(moment(prevStart), "minutes")
          : 0;
      const length = prevLength > 0 ? prevLength : 60;
      const end = moment(changed.start).clone().add(length, "minutes");
      form.setFieldsValue({ end });
      all = { ...all, end };
      startBeforeEdit.current = changed.start;
      form.validateFields(["end"]).catch(() => undefined);
    }
    onFieldChange(all);
  };

  // Values filled in by the page (prefill / loading a booking) don't fire
  // onValuesChange; resync so hours + availability reflect them.
  useEffect(() => {
    if (formVersion) setFormValues(form.getFieldsValue());
  }, [formVersion, form]);

  const selectFloor = (_floor) => {
    setFloor(_floor);
    form.setFieldsValue({ roomId: undefined });
  };

  useEffect(() => {
    if (initialFloor) setFloor(String(initialFloor));
  }, [initialFloor]);

  useEffect(() => {
    setHourDiff(hoursBetween(formValues.start, formValues.end));
  }, [formValues.start, formValues.end]);

  useEffect(() => {
    if (makeStatus !== EMakeStatus.MAKE) {
      setSlotConflict(null);
      return;
    }

    const { roomId } = formValues;
    if (!formValues.start || !formValues.end || !roomId) {
      setSlotConflict(null);
      return;
    }

    const start = moment(formValues.start).format("YYYY-MM-DD HH:mm");
    const end = moment(formValues.end).format("YYYY-MM-DD HH:mm");

    let cancelled = false;
    const timer = setTimeout(() => {
      _checkBookingAvailability(start, end, roomId)
        .then((conflict) => {
          if (!cancelled) setSlotConflict(conflict || null);
        })
        .catch(() => {
          if (!cancelled) setSlotConflict(null);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formValues.start, formValues.end, formValues.roomId, makeStatus]);

  return (
    <Row justify="center" className="w-full meeting-room">
      <Row justify="center" className="w-full mt-10">
        <Col>
          <div className="uppercase text-primary-color text-2xl font-bold">
            Booking Room
          </div>
        </Col>
      </Row>
      <Row justify="start" className=" mt-5 w-full">
        <Form
          onFinish={submitRoomBooking}
          form={form}
          colon={false}
          onValuesChange={onValuesChange}
        >
          <Form.Item
            className="font-bold"
            name="title"
            label="Name Meeting"
            rules={[{ required: true }]}
          >
            <Input
              size="large"
              style={{ width: 600 }}
              disabled={makeStatus === EMakeStatus.READ}
            />
          </Form.Item>
          <Form.Item
            className="font-bold pad-left-form-label"
            name="description"
            label="Description"
          >
            <Input.TextArea
              rows={4}
              size="large"
              style={{ width: 600 }}
              disabled={makeStatus === EMakeStatus.READ}
            />
          </Form.Item>
          <Form.Item
            className="font-bold strict-error-form-item"
            name="start"
            label="Start"
            rules={[
              { required: true, message: "Please choose a start" },
              () => ({
                validator(_, value) {
                  // Only new bookings: editing a running booking keeps its start.
                  return makeStatus === EMakeStatus.MAKE &&
                    value &&
                    isPastSlot(value)
                    ? Promise.reject(new Error("That time has already passed"))
                    : Promise.resolve();
                },
              }),
            ]}
          >
            <DatePicker
              showTime={{
                format: "HH:mm",
                minuteStep: 30,
                hideDisabledOptions: true,
                defaultValue: moment("09:00", "HH:mm"),
              }}
              format="ddd D MMM YYYY · HH:mm"
              disabledDate={defaultDisabledDate}
              disabledTime={disabledTime}
              disabled={makeStatus === EMakeStatus.READ}
              placeholder="Select date and time"
              style={{ width: 260 }}
              onOpenChange={(open) => {
                if (open) startBeforeEdit.current = form.getFieldValue("start");
              }}
            />
          </Form.Item>
          <Row>
            <Form.Item
              className="font-bold strict-error-form-item"
              name="end"
              label="End"
              dependencies={["start"]}
              rules={[
                { required: true, message: "Please choose an end" },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (
                      !value ||
                      hoursBetween(getFieldValue("start"), value) > 0
                    ) {
                      return Promise.resolve();
                    }
                    return Promise.reject(
                      new Error("End must be after the start"),
                    );
                  },
                }),
              ]}
            >
              <DatePicker
                showTime={{
                  format: "HH:mm",
                  minuteStep: 30,
                  hideDisabledOptions: true,
                  defaultValue: moment("10:00", "HH:mm"),
                }}
                format="ddd D MMM YYYY · HH:mm"
                disabledDate={defaultDisabledDate}
                disabledTime={disabledTime}
                disabled={makeStatus === EMakeStatus.READ}
                placeholder="Select date and time"
                style={{ width: 260 }}
              />
            </Form.Item>
            {hourDiff > 0 && (
              <div className="hour-diff text-xl leading-9	ml-10">
                {hourDiff} Hour(s)
              </div>
            )}
          </Row>
          <Form.Item
            className="font-bold"
            name="floor"
            label="Floor"
            rules={[{ required: true }]}
          >
            <Select
              disabled={makeStatus === EMakeStatus.READ}
              className="selector-w-10"
              onChange={selectFloor}
            >
              {floorMetaData.isSuccess && floorMetaData.data.length > 0
                ? floorMetaData.data.map((floor) => (
                    <Select.Option key={floor.floor} value={floor.floor}>
                      {floor.floor}
                    </Select.Option>
                  ))
                : null}
            </Select>
          </Form.Item>
          <Form.Item
            className="font-bold"
            name="roomId"
            label="Rooms"
            rules={[{ required: true }]}
          >
            <Select
              size="large"
              style={{ width: 600 }}
              placeholder="Select Room"
              disabled={makeStatus === EMakeStatus.READ}
            >
              {rooms.length > 0 &&
                rooms.map((_room) => (
                  <Select.Option key={_room.id} value={_room.id}>
                    {_room.name}
                  </Select.Option>
                ))}
            </Select>
          </Form.Item>
          <Form.Item
            className="font-bold"
            name="type"
            label="Type"
            rules={[{ required: true }]}
            initialValue="internal"
          >
            <Select
              size="large"
              style={{ width: 600 }}
              disabled={makeStatus === EMakeStatus.READ}
            >
              <Select.Option value="internal">Internal</Select.Option>
              <Select.Option value="external">External</Select.Option>
            </Select>
          </Form.Item>
          {slotConflict && makeStatus === EMakeStatus.MAKE && (
            <Alert
              type="warning"
              showIcon
              style={{ width: 600, marginBottom: 16 }}
              message="This time slot is not available"
              description={
                <>
                  <strong>{slotConflict.title}</strong> is already booked on
                  this room (
                  {moment(slotConflict.start).format("DD MMM YYYY HH:mm")} –{" "}
                  {moment(slotConflict.end).format("DD MMM YYYY HH:mm")}).
                  Please choose another room or time.
                </>
              }
            />
          )}
          <Form.Item className="font-bold" name={"creator"} label="Created By">
            <Input size="large" style={{ width: 600 }} disabled={true} />
          </Form.Item>
          <Row className="mt-10" justify="center">
            {makeStatus === EMakeStatus.MAKE ? (
              <Col>
                <Form.Item>
                  <Button
                    size="large"
                    htmlType="submit"
                    className="rounded-btn ml-6"
                    type="primary"
                    disabled={!!slotConflict}
                  >
                    Save Booking
                  </Button>
                </Form.Item>
              </Col>
            ) : makeStatus === EMakeStatus.EDIT ? (
              <>
                <Col>
                  <Form.Item>
                    <Button
                      size="large"
                      onClick={updateRoomBooking}
                      className="secondary-btn rounded-btn"
                    >
                      Edit
                    </Button>
                  </Form.Item>
                </Col>
                <Col>
                  <Form.Item>
                    <Button
                      size="large"
                      onClick={removeRoomBooking}
                      className="rounded-btn ml-6"
                      danger
                      type="primary"
                    >
                      Delete
                    </Button>
                  </Form.Item>
                </Col>
              </>
            ) : null}
          </Row>
        </Form>
      </Row>
    </Row>
  );
}

export default MakeBookingForm;
