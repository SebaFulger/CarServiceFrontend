import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { mediaQuery } from '../layout/media-query';
import { DeviceStorage } from '../storage/device-storage';

export const THEME_CHOICES = ['system', 'light', 'dark'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

/** `public/theme.js` applies the same choice before the first paint. This keeps it up to date. */
@Injectable({ providedIn: 'root' })
export class Theme {
  private readonly document = inject(DOCUMENT);
  private readonly storage = inject(DeviceStorage);
  private readonly systemIsDark = mediaQuery('(prefers-color-scheme: dark)');
  private readonly chosen = signal<ThemeChoice>(this.stored());

  readonly choice = this.chosen.asReadonly();
  private readonly active = computed(() => {
    const choice = this.chosen();
    return choice === 'system' ? (this.systemIsDark() ? 'dark' : 'light') : choice;
  });

  constructor() {
    effect(() => {
      const root = this.document.documentElement;
      root.dataset['theme'] = this.active();
      // The browser bar around the app takes the colour of our own top bar.
      const surface = getComputedStyle(root).getPropertyValue('--color-surface').trim();
      this.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', surface);
    });
  }

  choose(choice: ThemeChoice): void {
    this.chosen.set(choice);
    if (choice === 'system') {
      this.storage.remove('theme');
    } else {
      this.storage.write('theme', choice);
    }
  }

  private stored(): ThemeChoice {
    const stored = this.storage.read('theme');
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  }
}
