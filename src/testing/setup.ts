import { configure } from '@testing-library/dom';
import { FakeBroadcastChannel } from './fake-broadcast-channel';
import { fakeMedia, resetMedia } from './media';

// The first test of a file also loads the pages it opens.
configure({ asyncUtilTimeout: 4000 });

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
