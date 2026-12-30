interface Year<Job> {
  readonly year: string;
  readonly jobs: readonly Job[];
}

/**
 * Work that comes newest first, with a heading for every year. Someone who looks for a job remembers about when it
 * was.
 */
export function byYear<Job extends { readonly serviceDate: string }>(
  jobs: readonly Job[],
): Year<Job>[] {
  const years = new Map<string, Job[]>();
  for (const job of jobs) {
    const year = job.serviceDate.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), job]);
  }
  return [...years].map(([year, jobs]) => ({ year, jobs }));
}
