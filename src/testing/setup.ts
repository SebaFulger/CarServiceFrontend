import { configure } from '@testing-library/dom';
import { FakeBroadcastChannel } from './fake-broadcast-channel';
import { fakeMedia, resetMedia } from './media';

// The first test of a file also loads the pages it opens.
configure({ asyncUtilTimeout: 4000 });

Object.assign(globalThis, { BroadcastChannel: FakeBroadcastChannel, matchMedia: fakeMedia });

afterEach(() => {
  vi.restoreAllMocks();
  resetMedia();
  localStorage.clear();
  document.cookie = 'XSRF-TOKEN=; max-age=0; path=/';
});
