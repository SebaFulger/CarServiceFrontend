const ROMANIA = /^(?:00)?40(?=\d{9}$)/;
const MOBILE = /^(?:\+4|004|4)?07\d{8}$/;

/** Whether both are one number, however it is written: a consent belongs to the number, and not to its spaces. */
export function isSamePhone(one: string, other: string): boolean {
  return keyOf(one) === keyOf(other);
}

/** Whether an SMS can go there. None goes to a landline or abroad (ADR 0025). */
export function isRomanianMobile(phone: string): boolean {
  return MOBILE.test(phone.replace(/[^\d+]+/g, ''));
}

function keyOf(phone: string): string {
  return phone.replace(/\D+/g, '').replace(ROMANIA, '0');
}
