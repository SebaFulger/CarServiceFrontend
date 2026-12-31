import { computed, inject, Injectable } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { Language, LanguageCode } from './language';
import { CountKey, TextKey } from './text-key';

type Params = Record<string, string | number>;

/**
 * The words on the screen, in the active language. The functions read the language signal, so a template
 * that calls them is rendered again when the language changes.
 */
@Injectable({ providedIn: 'root' })
export class Texts {
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(Language);
  private readonly plural = computed(() => new Intl.PluralRules(this.language.locale()));
  private readonly number = computed(() => new Intl.NumberFormat(this.language.locale()));

  /**
   * Numbers are written the way the language writes them. There is no key for a value that the API has learned since
   * this version of an app was made, and that shows as "other" (ADR 0020).
   */
  readonly t = (key: TextKey | undefined, params: Params = {}): string =>
    this.say(this.language.current(), key, params);

  /** The same in a language that may not be the one on the screen. Load it first, see `Language`. */
  say(language: LanguageCode, key: TextKey | undefined, params: Params = {}): string {
    const written = Object.entries(params).map(([name, value]) => [
      name,
      typeof value === 'number' ? this.number().format(value) : value,
    ]);
    return this.transloco.translate(
      key ?? 'app.unknown',
      Object.fromEntries(written) as Record<string, string>,
      language,
    );
  }

  /** A number with its noun: 1 mașină, 7 mașini, 143 de mașini. */
  readonly count = (key: CountKey, count: number): string => {
    const rule = this.plural().select(count);
    const form = rule === 'one' || rule === 'few' ? rule : 'other';
    return this.t(`${key}.${form}`, { count });
  };
}
