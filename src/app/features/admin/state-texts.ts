import { ShopState } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

export const STATE_TEXTS: Record<ShopState, TextKey> = {
  ACTIVE: 'admin.active',
  SUSPENDED: 'admin.suspended',
  CLOSED: 'admin.closed',
};

/** The same for all shops in a state. */
export const STATE_FILTERS: Record<ShopState, TextKey> = {
  ACTIVE: 'admin.which.ACTIVE',
  SUSPENDED: 'admin.which.SUSPENDED',
  CLOSED: 'admin.which.CLOSED',
};
