import { AppointmentStatus } from '../api/models';
import { TextKey } from './text-key';

export const APPOINTMENT_TEXTS = {
  REQUESTED: 'appointmentStatus.requested',
  CONFIRMED: 'appointmentStatus.confirmed',
  IN_SHOP: 'appointmentStatus.inShop',
  DONE: 'appointmentStatus.done',
  CANCELLED: 'appointmentStatus.cancelled',
  NO_SHOW: 'appointmentStatus.noShow',
} as const satisfies Record<AppointmentStatus, TextKey>;
