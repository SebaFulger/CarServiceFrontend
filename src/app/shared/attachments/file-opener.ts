import { inject, Injectable } from '@angular/core';

/** Shows a stored file whose address has to be asked for first. */
@Injectable({ providedIn: 'root', useFactory: () => inject(TabFileOpener) })
export abstract class FileOpener {
  /** Resolves to false if nothing was opened, also when there is no address. */
  abstract open(address: () => Promise<string | undefined>): Promise<boolean>;
}

@Injectable({ providedIn: 'root' })
class TabFileOpener extends FileOpener {
  async open(address: () => Promise<string | undefined>): Promise<boolean> {
    // Later on the browser would take it for an advertisement and refuse.
    const tab = window.open('', '_blank');
    const url = await address();
    if (tab === null || url === undefined) {
      tab?.close();
      return false;
    }
    tab.opener = null;
    tab.location.replace(url);
    return true;
  }
}
