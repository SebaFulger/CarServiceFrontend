import { SortDirection } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

export interface Sorting<Key extends string> {
  readonly sort: Key;
  readonly direction: SortDirection;
}

/** What a list can be sorted by, and the order that people expect at first: A to Z, newest first. */
export type SortOptions<Key extends string> = Record<
  Key,
  { readonly text: TextKey; readonly direction: SortDirection }
>;

/** Reads the order from the address, which anyone may have edited. */
export function readSorting<Key extends string>(
  options: SortOptions<Key>,
  fallback: Key,
  sort: string | undefined,
  direction: string | undefined,
): Sorting<Key> {
  const key = sort !== undefined && Object.hasOwn(options, sort) ? (sort as Key) : fallback;
  return {
    sort: key,
    direction: direction === 'ASC' || direction === 'DESC' ? direction : options[key].direction,
  };
}

/** Choosing the same column again turns the order around. */
export function nextSorting<Key extends string>(
  options: SortOptions<Key>,
  current: Sorting<Key>,
  sort: Key,
): Sorting<Key> {
  if (sort !== current.sort) {
    return { sort, direction: options[sort].direction };
  }
  return { sort, direction: current.direction === 'ASC' ? 'DESC' : 'ASC' };
}
