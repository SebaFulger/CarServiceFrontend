import { Injectable } from '@angular/core';

type Setting = 'language' | 'theme' | 'session';

/**
 * Small settings that stay on this device. Storage can be blocked or full, and nothing in the app may
 * depend on it. Never put a token or personal data here.
 */
@Injectable({ providedIn: 'root' })
export class DeviceStorage {
  read(setting: Setting): string | null {
    try {
      return localStorage.getItem(keyOf(setting));
    } catch {
      return null;
    }
  }

  write(setting: Setting, value: string): void {
    try {
      localStorage.setItem(keyOf(setting), value);
    } catch {
      // The choice then lasts until the page is closed.
    }
  }

  remove(setting: Setting): void {
    try {
      localStorage.removeItem(keyOf(setting));
    } catch {
      // Nothing was stored.
    }
  }
}

function keyOf(setting: Setting): string {
  return `carservice.${setting}`;
}
