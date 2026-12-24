import { lineRule } from '../../shared/forms/validators';

const FIRST_YEAR = 1900;

/** The API keeps only letters and digits, whatever the script, and counts those. */
export const plateRule = lineRule((line) =>
  /^[\p{L}\p{N}]{2,12}$/u.test(line.replace(/[^\p{L}\p{N}]/gu, ''))
    ? null
    : { INVALID_FORMAT: true },
);

/** I, O and Q are never part of a VIN, because they look like 1 and 0. */
export const vinRule = lineRule((line) =>
  /^[A-HJ-NPR-Z0-9]{17}$/i.test(line.replace(/[\s-]/g, '')) ? null : { INVALID_FORMAT: true },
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
