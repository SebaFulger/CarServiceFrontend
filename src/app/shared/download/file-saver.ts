import { inject, Injectable } from '@angular/core';

/** Safari on a phone asks whether to download, and reads the file only after the answer. */
const KEPT_FOR_MS = 60_000;

/** Where a file goes that a person has asked for. In the app that is the sheet of the system. */
@Injectable({ providedIn: 'root', useFactory: () => inject(BrowserFileSaver) })
export abstract class FileSaver {
  /** Resolves to false if the person has changed their mind. */
  abstract save(file: Blob, name: string): Promise<boolean>;
}

/** Hands a file over to the browser, which saves it or asks what to do with it. */
@Injectable({ providedIn: 'root' })
class BrowserFileSaver extends FileSaver {
  save(file: Blob, name: string): Promise<boolean> {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, KEPT_FOR_MS);
    return Promise.resolve(true);
  }
}
