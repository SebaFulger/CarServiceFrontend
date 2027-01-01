const ROMANIA = /^(?:00)?40(?=\d{9}$)/;
const MOBILE = /07\d{8}/;

/** Whether both are one number, however it is written: a consent belongs to the number, and not to its spaces. */
export function isSamePhone(one: string, other: string): boolean {
  return keyOf(one) === keyOf(other);
}

/**
 * Whether there is a Romanian mobile number in a field, also as one of two. Without one no SMS goes there for certain
 * (ADR 0025). Only the server knows whether one does.
 */
export function hasMobileNumber(field: string): boolean {
  return MOBILE.test(digitsOf(field));
}

function keyOf(phone: string): string {
  return digitsOf(phone).replace(ROMANIA, '0');
}

function digitsOf(phone: string): string {
  return phone.replace(/\D+/g, '');
}
