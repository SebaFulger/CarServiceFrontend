import { readDay } from '../../core/i18n/days';

/** Calendar days, both included. Either end may be open. */
export interface Period {
  readonly from?: string;
  readonly to?: string;
}

/** Reads a period from the address, which anyone may have edited. */
export function readPeriod(first: string | undefined, last: string | undefined): Period {
  const from = readDay(first);
  const to = readDay(last);
  // The API refuses a period that ends before it starts.
  return from !== undefined && to !== undefined && from > to ? { from } : { from, to };
}
