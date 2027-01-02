import { AbstractControl } from '@angular/forms';
import { FieldErrorCode } from '../../core/api/models';
import { lineRule, toLine } from './validators';

const MAX_KILOMETRES = 9_999_999;
const MAX_INTEGER_DIGITS = 10;
const MAX_QUANTITY_DIGITS = 6;

export type Reading = { readonly value: number } | { readonly error: FieldErrorCode };

/** 142380, 142.380, 142,380 and 142 380 are all the same distance. */
export function readKilometres(typed: string): Reading {
  const digits = readWhole(toLine(typed));
  if (digits === undefined) {
    return { error: 'INVALID_FORMAT' };
  }
  const value = Number(digits);
  return value > MAX_KILOMETRES ? { error: 'OUT_OF_RANGE' } : { value };
}

/**
 * Reads an amount the way people write it: 1980, 1.980, 1.980,5 or 1980.50. The amount stays text until
 * it is complete, and nothing is ever calculated with it.
 *
 * A dot or comma with three digits behind it could mean thousands or decimals. It means thousands if the
 * active language groups with it. Otherwise it is refused, because guessing could be wrong by a factor
 * of a thousand.
 */
export function readAmount(typed: string, groupMark: string): Reading {
  const match = /^([\d., ]*?)([.,]?)(\d*)$/.exec(toLine(typed));
  if (match === null) {
    return { error: 'INVALID_FORMAT' };
  }
  const [, before, mark, after] = match;
  const whole =
    mark === '' ||
    (after.length === 3 && (before.includes(mark) || (mark === groupMark && /^\d+$/.test(before))));
  const digits = readWhole(whole ? before + mark + after : before);
  const decimals = whole ? '' : after;
  if (digits === undefined || (!whole && before.includes(mark))) {
    return { error: 'INVALID_FORMAT' };
  }
  if (decimals.length > 2) {
    return { error: 'TOO_MANY_DECIMALS' };
  }
  return digits.length > MAX_INTEGER_DIGITS
    ? { error: 'OUT_OF_RANGE' }
    : { value: Number(`${digits}.${decimals}`) };
}

/**
 * Reads how many hours or pieces: 2, 1,5 or 0.333. Nobody writes thousands of them, so unlike in an amount
 * a dot or a comma is always the one before the decimals, whatever the keyboard offers.
 */
export function readQuantity(typed: string): Reading {
  const match = /^(\d*)(?:[.,](\d*))?$/.exec(toLine(typed));
  const [, whole = '', decimals = ''] = match ?? [];
  if (whole + decimals === '') {
    return { error: 'INVALID_FORMAT' };
  }
  if (decimals.length > 3) {
    return { error: 'TOO_MANY_DECIMALS' };
  }
  const digits = whole.replace(/^0+/, '');
  const value = Number(`${digits}.${decimals}`);
  return digits.length > MAX_QUANTITY_DIGITS || !/[1-9]/.test(whole + decimals)
    ? { error: 'OUT_OF_RANGE' }
    : { value };
}

/** For a form that has been checked. */
export function valueOf(reading: Reading): number {
  if ('error' in reading) {
    throw new Error(`The form was sent with ${reading.error}`);
  }
  return reading.value;
}

export const kilometresRule = lineRule((line) => mistake(readKilometres(line)));

export const quantityRule = lineRule((line) => mistake(readQuantity(line)));

/** The mark is asked for each time, because the language can change. */
export const amountRule = (groupMark: () => string) =>
  lineRule((line) => mistake(readAmount(line, groupMark())));

/** Writes a number the usual way once it is complete, which also shows how it was understood. */
export function tidy(
  control: AbstractControl<string>,
  reading: Reading,
  format: (value: number) => string,
): void {
  if ('value' in reading) {
    control.setValue(format(reading.value));
  }
}

/**
 * The digits of a whole number, if its thousands are grouped properly or not at all. Nobody groups after a
 * zero: 0.500 is a half.
 */
function readWhole(text: string): string | undefined {
  return /^(?:\d+|[1-9]\d{0,2}([., ])\d{3}(?:\1\d{3})*)$/.test(text)
    ? text.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
    : undefined;
}

function mistake(reading: Reading) {
  return 'error' in reading ? { [reading.error]: true as const } : null;
}
