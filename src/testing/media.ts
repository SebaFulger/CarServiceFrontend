/** jsdom has no `matchMedia`. Tests run on a desktop in light colours unless they say otherwise. */
const WIDE = '(min-width: 60rem)';
/** jsdom does not animate, so dialogs have to appear at once. */
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const lists = new Map<string, FakeMediaQueryList>();

class FakeMediaQueryList extends EventTarget {
  constructor(
    readonly media: string,
    public matches: boolean,
  ) {
    super();
  }
}

export function fakeMedia(media: string): MediaQueryList {
  const list =
    lists.get(media) ?? new FakeMediaQueryList(media, media === WIDE || media === REDUCED_MOTION);
  lists.set(media, list);
  return list as unknown as MediaQueryList;
}

export function setMedia(media: string, matches: boolean): void {
  const list = fakeMedia(media) as unknown as FakeMediaQueryList;
  list.matches = matches;
  list.dispatchEvent(new Event('change'));
}

export function usePhone(): void {
  setMedia(WIDE, false);
}

export function resetMedia(): void {
  lists.clear();
}
