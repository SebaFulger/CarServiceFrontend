import { ApiShopSettings, ContactChannel, Customer, NoticeKind } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

/** What keeps a customer from getting messages, as it goes on after "Clientul nu primește mesaje:". */
export const BARRIER_TEXTS = {
  noCustomer: 'reach.noCustomer',
  archived: 'reach.archived',
  allOff: 'reach.allOff',
  off: 'reach.off',
  stopped: 'reach.stopped',
  noConsent: 'reach.noConsent',
  noAddress: 'reach.noAddress',
  smsOff: 'reach.smsOff',
} as const satisfies Record<string, TextKey>;

export type Barrier = keyof typeof BARRIER_TEXTS;

/** Either how they can be written to, or why not. */
export type Reach =
  | { readonly channel: ContactChannel; readonly barrier?: undefined }
  | { readonly channel?: undefined; readonly barrier: Barrier };

/**
 * Whether the shop may write to a customer about something, and how, by the rules of the server (ADR 0024). It looks again
 * before each message, so this only tells people what to expect.
 *
 * @param kind Left out to ask about messages of any kind.
 */
export function reachOf(
  customer: Customer | undefined,
  { notices, sms }: ApiShopSettings,
  kind?: NoticeKind,
): Reach {
  if (customer === undefined) {
    return { barrier: 'noCustomer' };
  }
  const { smsConsentAt, emailConsentAt, email, phone, preferredChannel } = customer;
  if (customer.archivedAt !== undefined) {
    return { barrier: 'archived' };
  }
  if (notices.length === 0) {
    return { barrier: 'allOff' };
  }
  if (kind !== undefined && !notices.includes(kind)) {
    return { barrier: 'off' };
  }
  if (smsConsentAt === undefined && emailConsentAt === undefined) {
    return { barrier: customer.messagesStoppedAt === undefined ? 'noConsent' : 'stopped' };
  }
  const byEmail = emailConsentAt !== undefined && email !== undefined;
  const bySms = smsConsentAt !== undefined && phone !== undefined && sms.available;
  if (bySms && (preferredChannel === 'SMS' || !byEmail)) {
    return { channel: 'SMS' };
  }
  if (byEmail) {
    return { channel: 'EMAIL' };
  }
  return { barrier: emailConsentAt === undefined ? 'smsOff' : 'noAddress' };
}
