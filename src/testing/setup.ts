import { FakeBroadcastChannel } from './fake-broadcast-channel';

Object.assign(globalThis, { BroadcastChannel: FakeBroadcastChannel });

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.cookie = 'XSRF-TOKEN=; max-age=0; path=/';
});
