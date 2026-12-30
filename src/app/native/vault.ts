import { KeychainAccess, SecureStorage } from '@aparajita/capacitor-secure-storage';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Injectable } from '@angular/core';

/** The refresh token, and to whom it belongs. */
export interface KeptSession {
  readonly token: string;
  readonly userId: string;
}

interface Entries {
  /** Whoever is signed in. */
  readonly session: KeptSession;
  /** Tokens of people who have left while the server could not be reached. They are only good for ending. */
  readonly leaving: readonly string[];
  /** The id of whoever has asked to delete their account, until it is known what became of it. */
  readonly deleting: string;
  /** Apple or Google have an address of this phone. */
  readonly receiving: 'yes';
}

type Entry = keyof Entries | `lock.${string}` | `key.${string}` | `push.${string}`;
type Value<Name extends Entry> = Name extends keyof Entries
  ? Entries[Name]
  : Name extends `lock.${string}`
    ? 'on' | 'off'
    : Name extends `push.${string}`
      ? 'on' | 'off' | 'ending'
      : string;

const MARKER = { path: 'installed', directory: Directory.LibraryNoCloud };
const NOT_FOUND = 'OS-PLUG-FILE-0008';

/**
 * Keychain on iOS, a key of the Keystore on Android (ADR 0016). Readable only on this phone while it is unlocked,
 * and in no backup.
 */
@Injectable({ providedIn: 'root' })
export class Vault {
  private readonly opened = this.open();

  async read<Name extends Entry>(name: Name): Promise<Value<Name> | null> {
    await this.opened;
    return (await SecureStorage.get(name, false)) as Value<Name> | null;
  }

  async write<Name extends Entry>(name: Name, value: Value<Name>): Promise<void> {
    await this.opened;
    await SecureStorage.set(name, value as string | Record<string, unknown> | unknown[], false);
  }

  async remove(name: Entry): Promise<void> {
    await this.opened;
    await SecureStorage.remove(name);
  }

  /**
   * iOS keeps the entries of an app that is deleted, but not its files. Without our file this is a new installation,
   * maybe of someone else.
   */
  private async open(): Promise<void> {
    await SecureStorage.setDefaultKeychainAccess(KeychainAccess.whenUnlockedThisDeviceOnly);
    try {
      await Filesystem.stat(MARKER);
    } catch (error) {
      // Any other failure must not sign anybody out.
      if ((error as { readonly code?: string }).code !== NOT_FOUND) {
        throw error;
      }
      await SecureStorage.clear();
      await Filesystem.writeFile({
        ...MARKER,
        data: '1',
        encoding: Encoding.UTF8,
        recursive: true,
      });
    }
  }
}
