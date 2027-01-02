import { EnvironmentProviders, inject, isDevMode, provideAppInitializer } from '@angular/core';
import {
  provideTransloco,
  provideTranslocoTranspiler,
  Translation,
  TranslocoLoader,
  TranslocoTranspiler,
  TranspileParams,
} from '@jsverse/transloco';
import ro from '../../../i18n/ro.json';
import { Language, LANGUAGES } from './language';

/** Romanian comes with the app, so there is always something to read. English is loaded when needed. */
class BundledTexts implements TranslocoLoader {
  async getTranslation(language: string): Promise<Translation> {
    return language === 'en' ? (await import('../../../i18n/en.json')).default : ro;
  }
}

/**
 * Fills in values once. The default of Transloco also looks for placeholders in the values, so a car
 * that someone has named "{{ car }}" would keep it busy forever.
 */
class SinglePassTranspiler implements TranslocoTranspiler {
  transpile({ value, params = {} }: TranspileParams): unknown {
    return typeof value === 'string'
      ? value.replace(/\{\{ (\w+) \}\}/g, (_placeholder, name: string) => String(params[name]))
      : value;
  }
}

export function provideTexts(): (EnvironmentProviders | EnvironmentProviders[])[] {
  return [
    provideTransloco({
      config: { availableLangs: [...LANGUAGES], defaultLang: 'ro', prodMode: !isDevMode() },
      loader: BundledTexts,
    }),
    provideTranslocoTranspiler(SinglePassTranspiler),
    provideAppInitializer(() => inject(Language).start()),
  ];
}
