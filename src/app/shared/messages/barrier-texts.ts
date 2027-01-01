import { MessageBarrier } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

/**
 * Why no message reaches a customer, as it goes on after "Clientul nu primește mesaje:". What is missing here is about one
 * appointment, which has whole sentences for it.
 */
export const BARRIER_TEXTS: Partial<Record<MessageBarrier, TextKey>> = {
  BLOCKED_BY_PLATFORM: 'reach.blocked',
  PREMIUM_NUMBER: 'reach.premium',
  PAUSED: 'reach.paused',
  NO_CUSTOMER: 'reach.noCustomer',
  ARCHIVED: 'reach.archived',
  SWITCHED_OFF: 'reach.switchedOff',
  STOPPED: 'reach.stopped',
  NO_CONSENT: 'reach.noConsent',
  ADDRESS_REFUSED: 'reach.refused',
  NO_MOBILE_NUMBER: 'reach.notMobile',
  SMS_OFF: 'reach.smsOff',
  NO_ADDRESS: 'reach.noAddress',
  LIMIT: 'reach.limit',
};
