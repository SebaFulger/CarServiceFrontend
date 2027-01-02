import { Appointment, ServiceRecord, ServiceRecordStatus } from '../core/api/models';

/**
 * What the server makes of an appointment when a job arrives that was begun from it (ADR 0026). If the appointment is for
 * another car by then, the job is saved without it.
 */
export function startedWith(appointment: Appointment, job: ServiceRecord): Appointment {
  const { vehicle, status } = appointment;
  if (vehicle !== undefined && vehicle.id !== job.vehicle.id) {
    return appointment;
  }
  return {
    ...appointment,
    ...(vehicle === undefined && { vehicle: job.vehicle, customer: job.customer }),
    serviceRecordId: job.id,
    status: isFinished(job.status) ? 'DONE' : status === 'CONFIRMED' ? 'IN_SHOP' : status,
  };
}

export function isFinished(status: ServiceRecordStatus | null | undefined): boolean {
  return status === 'DONE' || status === 'INVOICED';
}
