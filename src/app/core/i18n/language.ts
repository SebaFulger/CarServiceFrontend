import { computed, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import { ApiLanguage } from '../api/models';
import { DeviceStorage } from '../storage/device-storage';

export const LANGUAGES = ['ro', 'en'] as const;
export type LanguageCode = (typeof LANGUAGES)[number];

/** British conventions for English: day before month, and a comma between thousands. */
export const LANGUAGE_LOCALES: Record<LanguageCode, string> = { ro: 'ro-RO', en: 'en-GB' };
const API_LANGUAGES: Record<LanguageCode, ApiLanguage> = { ro: 'RO', en: 'EN' };

@Injectable({ providedIn: 'root' })
export class Language {
  private readonly transloco = inject(TranslocoService);
  private readonly storage = inject(DeviceStorage);
  private readonly document = inject(DOCUMENT);
  private readonly active = signal<LanguageCode>('ro');

  readonly current = this.active.asReadonly();
  readonly locale = computed(() => LANGUAGE_LOCALES[this.active()]);

  /** As the API writes it. */
  forApi(): ApiLanguage {
    return API_LANGUAGES[this.active()];
  }

  /** An earlier choice on this device, else the first browser language we speak, else Romanian. */
  async start(): Promise<void> {
    const preferred = [this.storage.read('language'), ...navigator.languages]
      .map((tag) => tag?.slice(0, 2).toLowerCase())
      .find(isLanguage);
    try {
      await this.use(preferred ?? 'ro');
    } catch {
      // The other texts could not be downloaded. An app in Romanian is better than a blank page.
      await this.use('ro');
    }
  }

  /** Fails if the texts cannot be downloaded. The language stays as it was then. */
  async choose(language: LanguageCode): Promise<void> {
    await this.use(language);
    this.storage.write('language', language);
  }

  /** Fetches the texts of a language that is not the one on the screen. */
  async load(language: ApiLanguage): Promise<void> {
    await firstValueFrom(this.transloco.load(codeOf(language)), { defaultValue: undefined });
  }

  /** For a page that belongs to a shop and not to this device. What was chosen here is not forgotten. */
  async show(language: ApiLanguage): Promise<void> {
    await this.use(codeOf(language));
  }

  private async use(language: LanguageCode): Promise<void> {
    // The signal changes only once the texts are there, so nobody sees a key instead of a text.
    await firstValueFrom(this.transloco.load(language), { defaultValue: undefined });
    this.transloco.setActiveLang(language);
    this.document.documentElement.lang = language;
    this.active.set(language);
  }
}

export function codeOf(language: ApiLanguage): LanguageCode {
  return language === 'RO' ? 'ro' : 'en';
}

function isLanguage(tag: string | undefined): tag is LanguageCode {
  return LANGUAGES.some((language) => language === tag);
}
