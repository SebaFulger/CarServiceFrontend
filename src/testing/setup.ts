import { configure } from '@testing-library/dom';
import { FakeBroadcastChannel } from './fake-broadcast-channel';
import { fakeMedia, resetMedia } from './media';

// Below the limit for a whole test in vitest-base.config.mjs, so that a failure says what was missing.
configure({ asyncUtilTimeout: 10_000 });

Object.assign(globalThis, {
  BroadcastChannel: FakeBroadcastChannel,
  matchMedia: fakeMedia,
  // jsdom has no layout, so it cannot scroll.
  scrollTo: () => undefined,
});
Element.prototype.scrollIntoView = () => undefined;

afterEach(() => {
  vi.restoreAllMocks();
  // Dialogs and short messages stand next to the app, so they outlive it.
  document.body.replaceChildren();
  resetMedia();
  localStorage.clear();
  document.cookie = 'XSRF-TOKEN=; max-age=0; path=/';
});
