import { Feature } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

/** What can be switched off, and what that means. Without a word for a new one the app does not build. */
export const FEATURE_TEXTS: Record<Feature, { readonly name: TextKey; readonly off: TextKey }> = {
  REGISTRATION: { name: 'admin.feature.registration', off: 'admin.feature.registrationOff' },
  CUSTOMER_MESSAGES: { name: 'admin.feature.messages', off: 'admin.feature.messagesOff' },
  SMS: { name: 'admin.feature.sms', off: 'admin.feature.smsOff' },
  UPLOADS: { name: 'admin.feature.uploads', off: 'admin.feature.uploadsOff' },
  PHONE_NOTIFICATIONS: {
    name: 'admin.feature.notifications',
    off: 'admin.feature.notificationsOff',
  },
};
