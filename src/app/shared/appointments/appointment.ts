import { Appointment } from '../../core/api/models';

/** Nobody comes, so the time is free again. */
export function hasFallenAway({ status }: Appointment): boolean {
  return status === 'CANCELLED' || status === 'NO_SHOW';
}

/** The form for the job that comes of an appointment. It takes the appointment as `appointmentId`. */
export function workAddressOf({ vehicle }: Appointment): string {
  return vehicle === undefined
    ? '/service-records/new'
    : `/vehicles/${vehicle.id}/service-records/new`;
}
