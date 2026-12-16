import { Form, message, Modal } from "antd";
import moment from "moment";
import { useRouter } from "next/router";
import { ReactElement, useEffect, useState } from "react";
import { useQueryClient } from "react-query";
import MakeBookingForm from "../../../components/booking/MakeBookingForm";
import LayoutHOC from "../../../layout/LayoutHOC";
import { EMakeStatus } from "../../../services/meetingRoom/meeting-room.model";
import {
  _createBooking,
  _getBookingEventById,
  _removeMeetingEvent,
  _updateMeetingEvent,
} from "../../../services/meetingRoom/meeting-room.service";

interface Props {}

function MakeBooking({}: Props): ReactElement {
  const router = useRouter();
  const [form] = Form.useForm();
  const [makeStatus, setMakeStatus] = useState(EMakeStatus.MAKE);
  const [editFloor, setEditFloor] = useState<string | undefined>();
  const [formVersion, setFormVersion] = useState(0);
  const toApi = (m) => moment(m).format("YYYY-MM-DD HH:mm");
  const queryClient = useQueryClient();

  // Bookings are cached for 30s; drop that cache after any change so the
  // calendar shows the new state immediately when we navigate back.
  const refreshBookings = () => queryClient.invalidateQueries("meeting-events");

  const submitRoomBooking = (): void => {
    form.validateFields().then(async (_formValues) => {
      const startTime = toApi(_formValues.start);
      const endTime = toApi(_formValues.end);
      let set = {} as any;
      set.title = _formValues.title;
      set.description = _formValues.description;
      set.start = startTime;
      set.end = endTime;
      set.roomId = _formValues.roomId;
      set.type = _formValues.type;
      set.allDay = _formValues.allDay;

      try {
        await _createBooking(set);
        await refreshBookings();
        message.success("Created Successfully");
        router.push("/booking/");
      } catch (e) {
        const apiMessage =
          e?.response?.data?.message || e?.response?.data?.error;
        let errMessage = Array.isArray(apiMessage)
          ? apiMessage.join(", ")
          : apiMessage || "Booking failed";
        if (e?.response?.status === 400) {
          errMessage =
            errMessage === "Duplicated Booking" ||
            String(errMessage).includes("Duplicated Booking")
              ? "This room is already booked for the selected time. Please choose another room or time slot."
              : errMessage;
        }
        message.error(errMessage);
      }
    });
  };

  const updateRoomBooking = async (): Promise<void> => {
    form.validateFields().then(async (_formValues) => {
      const startTime = toApi(_formValues.start);
      const endTime = toApi(_formValues.end);
      let set = {} as any;
      set.title = _formValues.title;
      set.description = _formValues.description;
      set.start = startTime;
      set.end = endTime;
      set.roomId = _formValues.roomId;
      set.type = _formValues.type;
      set.allDay = _formValues.allDay;

      try {
        await _updateMeetingEvent(router.query.id, set);
        await refreshBookings();
        message.success("Updated Successfully");
        router.push("/booking/");
      } catch (e) {
        const apiMessage =
          e?.response?.data?.message || e?.response?.data?.error;
        let errMessage = Array.isArray(apiMessage)
          ? apiMessage.join(", ")
          : apiMessage || "Update failed";
        if (e?.response?.status === 400) {
          errMessage =
            errMessage === "Duplicated Booking" ||
            String(errMessage).includes("Duplicated Booking")
              ? "This room is already booked for the selected time. Please choose another room or time slot."
              : errMessage;
        }
        message.error(errMessage);
      }
    });
  };

  const removeRoomBooking = async (): Promise<void> => {
    Modal.confirm({
      title: "Delete this booking?",
      content: "This cannot be undone.",
      okText: "Delete",
      okType: "danger",
      cancelText: "Cancel",
      onOk: async () => {
        try {
          await _removeMeetingEvent(router.query.id);
          await refreshBookings();
          message.success("Deleted Successfully");
          router.push("/booking/");
        } catch (e) {
          const apiMessage =
            e?.response?.data?.message || e?.response?.data?.error;
          message.error(
            Array.isArray(apiMessage)
              ? apiMessage.join(", ")
              : apiMessage || "Delete failed",
          );
        }
      },
    });
  };

  async function getMeetingDetailsFromId(id) {
    try {
      const meetingDetails = await _getBookingEventById(id);
      if (meetingDetails.isOwner) {
        setMakeStatus(EMakeStatus.EDIT);
      } else {
        setMakeStatus(EMakeStatus.READ);
      }

      form.setFieldsValue({
        title: meetingDetails.title,
        description: meetingDetails.description,
        floor: meetingDetails.room.floor,
        roomId: meetingDetails.room.id,
        start: moment(meetingDetails.start),
        end: moment(meetingDetails.end),
        creator: meetingDetails.creator?.nameTH,
      });
      setEditFloor(
        meetingDetails.room?.floor != null
          ? String(meetingDetails.room.floor)
          : undefined,
      );
      setFormVersion((v) => v + 1);
    } catch (e) {
      router.push("/");
    }
  }

  useEffect(() => {
    const id = +router.query.id;
    if (id) {
      getMeetingDetailsFromId(id);
    } else if (typeof router.query.date === "string") {
      // Prefill the day picked on the booking calendar (new bookings only).
      const date = moment(router.query.date, "YYYY-MM-DD", true);
      if (
        date.isValid() &&
        !date.isBefore(moment(), "day") &&
        !form.getFieldValue("start") &&
        !form.getFieldValue("end")
      ) {
        const q = router.query;
        const at = (hhmm: unknown) =>
          typeof hhmm === "string" && /^\d{2}:\d{2}$/.test(hhmm)
            ? moment(`${router.query.date} ${hhmm}`, "YYYY-MM-DD HH:mm")
            : undefined;
        const roomId =
          typeof q.roomId === "string" && /^\d+$/.test(q.roomId)
            ? Number(q.roomId)
            : undefined;
        const floor = typeof q.floor === "string" ? q.floor : undefined;
        // Default start: 09:00, or the next half hour if that's today and
        // already past. The end defaults to 1 hour later.
        const defaultStart = () => {
          const nine = moment(`${router.query.date} 09:00`, "YYYY-MM-DD HH:mm");
          if (!date.isSame(moment(), "day") || moment().isBefore(nine))
            return nine;
          const next = moment()
            .startOf("hour")
            .add(moment().minutes() < 30 ? 30 : 60, "minutes");
          return next.hours() < 19 ? next : undefined;
        };
        const start = at(q.start) ?? defaultStart();
        const end = at(q.end) ?? (start && start.clone().add(1, "hour"));
        // Carried over from the calendar's quick-create ("More options").
        form.setFieldsValue({
          ...(start && { start }),
          ...(end && { end }),
          ...(typeof q.title === "string" && { title: q.title }),
          ...((q.type === "internal" || q.type === "external") && {
            type: q.type,
          }),
          ...(floor && { floor }),
          ...(floor && roomId && { roomId }),
        });
        if (floor) setEditFloor(floor);
        setFormVersion((v) => v + 1);
      }
    }

    return () => setMakeStatus(EMakeStatus.MAKE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  return (
    <LayoutHOC>
      <MakeBookingForm
        submitRoomBooking={submitRoomBooking}
        form={form}
        updateRoomBooking={updateRoomBooking}
        removeRoomBooking={removeRoomBooking}
        makeStatus={makeStatus}
        initialFloor={editFloor}
        formVersion={formVersion}
      />
    </LayoutHOC>
  );
}

export default MakeBooking;
