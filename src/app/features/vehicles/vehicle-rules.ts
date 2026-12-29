import { lineRule } from '../../shared/forms/validators';

const FIRST_YEAR = 1900;

/** The API keeps only letters and digits, whatever the script, and counts those. */
export const plateRule = lineRule((line) =>
  /^[\p{L}\p{N}]{2,12}$/u.test(line.replace(/[^\p{L}\p{N}]/gu, ''))
    ? null
    : { INVALID_FORMAT: true },
);

/** I, O and Q are never part of a VIN, because they look like 1 and 0. */
export function readVin(typed: string): string | undefined {
  const vin = typed.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin) ? vin : undefined;
}

export const vinRule = lineRule((line) =>
  readVin(line) === undefined ? { INVALID_FORMAT: true } : null,
);

/** Next year's models are sold this year. Which year it is depends on the shop, not on the device. */
export const yearRule = (today: () => string) =>
  lineRule((line) => {
    if (!/^\d{4}$/.test(line)) {
      return { INVALID_FORMAT: true };
    }
    const year = Number(line);
    const nextYear = Number.parseInt(today(), 10) + 1;
    return year < FIRST_YEAR || year > nextYear ? { OUT_OF_RANGE: true } : null;
  });

const SHORTEST_REASON = 3;
const LONGEST_REASON = 500;

export const reasonRule = lineRule((line) => {
  if (line.length < SHORTEST_REASON) {
    return { TOO_SHORT: true };
  }
  return line.length > LONGEST_REASON ? { TOO_LONG: { limit: LONGEST_REASON } } : null;
});
