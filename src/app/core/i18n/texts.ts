import { computed, inject, Injectable } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { Language } from './language';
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

  readonly t = (key: TextKey, params: Params = {}): string =>
    this.transloco.translate(key, params, this.language.current());

  /** A number with its noun: 1 mașină, 7 mașini, 143 de mașini. */
  readonly count = (key: CountKey, count: number): string => {
    const rule = this.plural().select(count);
    const form = rule === 'one' || rule === 'few' ? rule : 'other';
    return this.t(`${key}.${form}`, { count: this.number().format(count) });
  };
}
