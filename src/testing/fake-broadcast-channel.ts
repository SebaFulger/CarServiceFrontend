const channels = new Set<FakeBroadcastChannel>();

/** Reaches the other channels of the same name at once, and never leaves the test file. */
export class FakeBroadcastChannel extends EventTarget {
  constructor(readonly name: string) {
    super();
    channels.add(this);
  }

  postMessage(data: unknown): void {
    for (const channel of channels) {
      if (channel !== this && channel.name === this.name) {
        channel.dispatchEvent(new MessageEvent('message', { data }));
      }
    }
  }

  close(): void {
    channels.delete(this);
  }
}
