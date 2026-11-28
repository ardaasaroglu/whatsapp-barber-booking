export type Locale = "tr" | "en";

export type AppointmentType = "BOOKING" | "BLOCKED";
export type AppointmentSource = "WHATSAPP" | "BARBER";
export type AppointmentStatus = "CONFIRMED" | "CANCELLED";

/** One taken 30-minute slot: a customer booking, or a slot the barber closed. */
export interface Appointment {
  id: string;
  /** ISO 8601 instant in UTC. Always on a :00 or :30 boundary in Istanbul time. */
  startTime: string;
  customerName: string;
  customerPhone: string | null;
  /** WhatsApp business-scoped user ID (or phone) of the customer who booked through the bot. */
  waSenderId: string | null;
  type: AppointmentType;
  source: AppointmentSource;
  status: AppointmentStatus;
  createdAt: string;
}

export interface NewAppointment {
  startTime: string;
  customerName: string;
  customerPhone: string | null;
  waSenderId: string | null;
  type: AppointmentType;
  source: AppointmentSource;
}

/** The shop's routine week. */
export interface Settings {
  /** "HH:MM" Istanbul time, on :00 or :30. */
  openTime: string;
  /** "HH:MM" Istanbul time. The last slot starts 30 minutes before this. */
  closeTime: string;
  /** 0 = Sunday ... 6 = Saturday. */
  closedWeekdays: number[];
}

export const DEFAULT_SETTINGS: Settings = {
  openTime: "09:00",
  closeTime: "20:00",
  closedWeekdays: [0],
};

/** What the bot remembers about a WhatsApp customer. */
export interface Contact {
  senderId: string;
  phone: string | null;
  name: string | null;
  /** When the customer last wrote. A gap of 6+ hours starts a new conversation. */
  lastInboundAt: string | null;
  /** The barber replied by hand: the bot stays quiet until this instant. */
  pausedUntil: string | null;
}

/** Why a day takes no new bookings: the weekly day off, or a one-off closure. */
export type ClosedReason = "WEEKLY" | "CLOSURE" | null;
