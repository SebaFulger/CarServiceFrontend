import { NoticeKind } from '../api/models';
import { TextKey } from './text-key';

/** What a shop can write to its customers about. */
export const NOTICE_TEXTS: Record<NoticeKind, TextKey> = {
  APPOINTMENT: 'notices.appointment',
  INSPECTION: 'notices.inspection',
  INSURANCE: 'notices.insurance',
  ROAD_TAX: 'notices.roadTax',
  MAINTENANCE: 'notices.maintenance',
};
