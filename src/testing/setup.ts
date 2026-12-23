import { configure } from '@testing-library/dom';
import { FakeBroadcastChannel } from './fake-broadcast-channel';
import { fakeMedia, resetMedia } from './media';

// The first test of a file also loads the pages it opens, which takes seconds on a busy machine. The
// limits only end a test that would fail anyway.
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });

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
