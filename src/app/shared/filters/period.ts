/** Calendar days, both included. Either end may be open. */
export interface Period {
  readonly from?: string;
  readonly to?: string;
}

/** Reads a period from the address, which anyone may have edited. */
export function readPeriod(first: string | undefined, last: string | undefined): Period {
  const from = day(first);
  const to = day(last);
  // The API refuses a period that ends before it starts.
  return from !== undefined && to !== undefined && from > to ? { from } : { from, to };
}

function day(text = ''): string | undefined {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? text : NaN);
  // The 31st of February is read as the 3rd of March.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : undefined;
}
