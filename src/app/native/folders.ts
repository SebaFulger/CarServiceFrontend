import { DestroyRef, inject, Injectable } from '@angular/core';
import { CameraPhotos } from './camera-photos';
import { PersonFolder } from './person-folder';
import { Vault } from './vault';

/** The folders of the people who use this phone, one after the other. Each has a key of its own (ADR 0016). */
@Injectable({ providedIn: 'root' })
export class Folders {
  private readonly vault = inject(Vault);
  private readonly cameraPhotos = inject(CameraPhotos);
  private readonly open = new Map<string, Promise<PersonFolder>>();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const folder of this.open.values()) {
        folder.then(
          (opened) => {
            opened.close();
          },
          () => undefined,
        );
      }
    });
  }

  of(userId: string): Promise<PersonFolder> {
    const folder = this.open.get(userId) ?? this.unlock(userId);
    this.open.set(userId, folder);
    // The vault may answer the next time.
    folder.catch(() => this.open.delete(userId));
    return folder;
  }

  /** The key goes first: whatever happens after that, nobody can read the files any more. */
  async delete(userId: string): Promise<void> {
    const open = this.open.get(userId);
    this.open.delete(userId);
    await this.vault.remove(`key.${userId}`);
    const folder = await open?.catch(() => undefined);
    await (folder?.deleteAll() ?? PersonFolder.delete(userId));
    await this.cameraPhotos.delete();
  }

  private async unlock(userId: string): Promise<PersonFolder> {
    const kept = await this.vault.read(`key.${userId}`);
    if (kept !== null) {
      return PersonFolder.open(userId, kept);
    }
    // Whatever is there was written with a key that is gone.
    await PersonFolder.delete(userId);
    const secret = await PersonFolder.newSecret();
    await this.vault.write(`key.${userId}`, secret);
    return PersonFolder.open(userId, secret);
  }
}
