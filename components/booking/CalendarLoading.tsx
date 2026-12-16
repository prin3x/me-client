import { Spin } from "antd";
import React from "react";

/**
 * Placeholder shown while the calendar code or its first data is loading:
 * a faint grid in the calendar's shape with a spinner, so the page doesn't
 * look empty or broken.
 */
function CalendarLoading({ text = "Loading rooms and bookings…" }) {
  return (
    <div
      className="booking-calendar-loading"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="booking-calendar-loading-head" />
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="booking-calendar-loading-row" />
      ))}
      <div className="booking-calendar-loading-center">
        <Spin size="large" />
        <div>{text}</div>
      </div>
    </div>
  );
}

export default CalendarLoading;
