import { getConfig } from '@testing-library/dom';

/** Waits until this holds. `vi.waitFor` alone gives up after a second, which is not enough on a busy machine. */
export function eventually<Result>(check: () => Result | Promise<Result>): Promise<Result> {
  return vi.waitFor(check, { timeout: getConfig().asyncUtilTimeout });
}
