import { ContactChannel } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

export const CHANNEL_TEXTS: Record<ContactChannel, TextKey> = {
  PHONE: 'customer.byPhone',
  SMS: 'customer.bySms',
  EMAIL: 'customer.byEmail',
};
