import { inject, Injectable } from '@angular/core';

export interface SharedLink {
  readonly title: string;
  readonly url: string;
}

/** Passes a link on to another app of this device, such as one for messages. */
@Injectable({ providedIn: 'root', useFactory: () => inject(BrowserLinkSharer) })
export abstract class LinkSharer {
  abstract readonly available: boolean;
  /** Fails if the link could not be passed on. */
  abstract share(link: SharedLink): Promise<'shared' | 'closed'>;
}

@Injectable({ providedIn: 'root' })
class BrowserLinkSharer extends LinkSharer {
  readonly available = 'share' in navigator;

  async share(link: SharedLink): Promise<'shared' | 'closed'> {
    try {
      await navigator.share(link);
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'closed';
      }
      throw error;
    }
  }
}
