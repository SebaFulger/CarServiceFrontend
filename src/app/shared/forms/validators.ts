import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { FieldErrorCode } from '../../core/api/models';

/**
 * Errors carry the codes of the API, so one text explains a mistake whether the browser or the server
 * finds it. The limits repeat the contract. The server checks everything again.
 */
type FieldErrors = Partial<Record<FieldErrorCode, true | { readonly limit: number }>>;

/** A single line of text as it is sent: pasted tabs and unusual spaces become plain ones. */
export function toLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** The API leaves out empty values and expects the same. */
export function toOptionalLine(text: string): string | undefined {
  return toLine(text) || undefined;
}

/** An empty field passes. Whether it may stay empty is up to `required`. */
export function lineRule(rule: (line: string) => FieldErrors | null): ValidatorFn {
  return ({ value }: AbstractControl<string>): ValidationErrors | null => {
    const line = toLine(value);
    return line === '' ? null : rule(line);
  };
}

export const required: ValidatorFn = ({ value }: AbstractControl<string>) =>
  value.trim() === '' ? ({ REQUIRED: true } satisfies FieldErrors) : null;

/** For something that has been done. Which day it is depends on the shop, so it is asked for each time. */
export const notInFuture = (today: () => string) =>
  lineRule((day) => (day > today() ? { IN_FUTURE: true } : null));

export function maxLength(limit: number): ValidatorFn {
  return lineRule((line) => (line.length > limit ? { TOO_LONG: { limit } } : null));
}

/** For text with several lines, which is sent as it is apart from the space around it. */
export function maxTextLength(limit: number): ValidatorFn {
  return ({ value }: AbstractControl<string>): FieldErrors | null =>
    value.trim().length > limit ? { TOO_LONG: { limit } } : null;
}

/** The schema `Email` of the contract. Not every mail server takes letters with diacritics. */
export const email = matches(
  /^(?=[^@]{1,64}@)[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z][A-Za-z0-9-]{0,61}[A-Za-z0-9]$/,
);
export const phone = matches(/^[0-9+()./ -]{5,30}$/);

const SHORTEST_REASON = 3;
const LONGEST_REASON = 500;

/** Why something is done that others will ask about, such as a mileage that does not fit what is known. */
export const reason = lineRule((line) => {
  if (line.length < SHORTEST_REASON) {
    return { TOO_SHORT: true };
  }
  return line.length > LONGEST_REASON ? { TOO_LONG: { limit: LONGEST_REASON } } : null;
});

const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_MAX_BYTES = 72;

/** The limit is in bytes because that is where bcrypt stops reading. */
export const newPassword: ValidatorFn = ({
  value,
}: AbstractControl<string>): FieldErrors | null => {
  if (value === '') {
    return null;
  }
  if (value.length < PASSWORD_MIN_LENGTH) {
    return { TOO_SHORT: true };
  }
  return new TextEncoder().encode(value).length > PASSWORD_MAX_BYTES ? { TOO_LONG: true } : null;
};

function matches(pattern: RegExp): ValidatorFn {
  return lineRule((line) => (pattern.test(line) ? null : { INVALID_FORMAT: true }));
}
