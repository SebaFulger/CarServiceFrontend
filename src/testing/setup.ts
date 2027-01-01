import { configure } from '@testing-library/dom';
import { FakeBroadcastChannel } from './fake-broadcast-channel';
import { FakeResizeObserver } from './fake-resize-observer';
import { fileWorkIsDone, watchFileWork } from './file-work';
import { fakeMedia, resetMedia } from './media';

// Below the limit for a whole test in vitest-base.config.mjs, so that a failure says what was missing.
configure({ asyncUtilTimeout: 10_000 });

Object.assign(globalThis, {
  BroadcastChannel: FakeBroadcastChannel,
  matchMedia: fakeMedia,
  ResizeObserver: FakeResizeObserver,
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

watchFileWork();
// The last one here is the first to run, before anything is cleaned up, and after those of the tests themselves.
afterEach(fileWorkIsDone);
