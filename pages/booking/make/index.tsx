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
  const queryClient = useQueryClient();

  // Bookings are cached for 30s; drop that cache after any change so the
  // calendar shows the new state immediately when we navigate back.
  const refreshBookings = () => queryClient.invalidateQueries("meeting-events");

  const submitRoomBooking = (): void => {
    form.validateFields().then(async (_formValues) => {
      const startTime =
        moment(_formValues.startDate).format("YYYY-MM-DD") +
        " " +
        moment(_formValues.startHour).format("HH:mm");
      const endTime =
        moment(_formValues.endDate).format("YYYY-MM-DD") +
        " " +
        moment(_formValues.endHour).format("HH:mm");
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
      const startTime =
        moment(_formValues.startDate).format("YYYY-MM-DD") +
        " " +
        moment(_formValues.startHour).format("HH:mm");
      const endTime =
        moment(_formValues.endDate).format("YYYY-MM-DD") +
        " " +
        moment(_formValues.endHour).format("HH:mm");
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
        startDate: moment(meetingDetails.start),
        startHour: moment(meetingDetails.start),
        endDate: moment(meetingDetails.end),
        endHour: moment(meetingDetails.end),
        creator: meetingDetails.creator?.nameTH,
      });
      setEditFloor(
        meetingDetails.room?.floor != null
          ? String(meetingDetails.room.floor)
          : undefined,
      );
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
        !form.getFieldValue("startDate") &&
        !form.getFieldValue("endDate")
      ) {
        form.setFieldsValue({ startDate: date, endDate: date.clone() });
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
      />
    </LayoutHOC>
  );
}

export default MakeBooking;
