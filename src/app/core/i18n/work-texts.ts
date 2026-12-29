import { ServiceRecordStatus, WorkLineKind } from '../api/models';
import { TextKey } from './text-key';

/** In the order in which work goes through them. */
export const STATUS_TEXTS: Record<ServiceRecordStatus, TextKey> = {
  DRAFT: 'status.draft',
  IN_PROGRESS: 'status.inProgress',
  DONE: 'status.done',
  INVOICED: 'status.invoiced',
};

export const KIND_TEXTS: Record<WorkLineKind, TextKey> = {
  LABOR: 'lines.labour',
  PART: 'lines.part',
};
