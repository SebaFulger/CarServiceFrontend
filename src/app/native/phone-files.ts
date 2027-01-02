import { inject, Injectable } from '@angular/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { FileOpener } from '../shared/attachments/file-opener';
import { FileSaver } from '../shared/download/file-saver';
import { LinkSharer, SharedLink } from '../shared/share-links/link-sharer';
import { toBase64 } from './base64';

/** What a person hands to another app lies here until the next one, the next start or signing out. */
const SHARED = { path: 'shared', directory: Directory.Cache };

@Injectable({ providedIn: 'root' })
export class SharedFiles {
  async put(file: Blob, name: string): Promise<string> {
    await this.clear();
    const { uri } = await Filesystem.writeFile({
      // A plate or a name may have a sign in it that would lead into another folder.
      path: `${SHARED.path}/${name.replace(/[/\\]/g, '-')}`,
      directory: SHARED.directory,
      data: await toBase64(file),
      recursive: true,
    });
    return uri;
  }

  async clear(): Promise<void> {
    // There may be no such folder.
    await Filesystem.rmdir({ ...SHARED, recursive: true }).catch(() => undefined);
  }
}

/** A web view has no folder for downloads. The sheet of the system can store, print and send a file. */
@Injectable({ providedIn: 'root' })
export class PhoneFileSaver extends FileSaver {
  private readonly sharedFiles = inject(SharedFiles);

  async save(file: Blob, name: string): Promise<boolean> {
    return (await share({ files: [await this.sharedFiles.put(file, name)] })) === 'shared';
  }
}

@Injectable({ providedIn: 'root' })
export class PhoneLinkSharer extends LinkSharer {
  readonly available = true;

  share({ title, url }: SharedLink): Promise<'shared' | 'closed'> {
    return share({ title, url });
  }
}

/** A stored file is at another origin, and Capacitor opens those in the browser of the phone. */
@Injectable({ providedIn: 'root' })
export class PhoneFileOpener extends FileOpener {
  async open(url: () => Promise<string | undefined>): Promise<boolean> {
    const address = await url();
    if (address !== undefined) {
      location.assign(address);
    }
    return address !== undefined;
  }
}

async function share(what: {
  readonly title?: string;
  readonly url?: string;
  readonly files?: string[];
}): Promise<'shared' | 'closed'> {
  try {
    await Share.share(what);
    return 'shared';
  } catch (error) {
    if (error instanceof Error && error.message === 'Share canceled') {
      return 'closed';
    }
    throw error;
  }
}
