import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { downloadProblem } from '../../core/api/problem';
import { Language, LanguageCode, LANGUAGES } from '../../core/i18n/language';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Overlays } from '../../core/overlays/overlays';
import { Segmented } from '../segmented/segmented';

@Component({
  selector: 'app-language-switch',
  imports: [Segmented],
  template: `
    <app-segmented
      [legend]="t('language.label')"
      [legendHidden]="short()"
      [options]="options()"
      [value]="language.current()"
      (chosen)="choose($event)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguageSwitch {
  /** RO and EN, where there is little room. */
  readonly short = input(false);

  protected readonly language = inject(Language);
  protected readonly t = inject(Texts).t;
  private readonly overlays = inject(Overlays);
  private readonly problemTexts = inject(ProblemTexts);
  private readonly segmented = viewChild.required(Segmented);

  protected readonly options = computed(() =>
    LANGUAGES.map((language) => {
      const name = this.t(`language.${language}`);
      return { value: language, name, text: this.short() ? language.toUpperCase() : name };
    }),
  );

  protected async choose(language: LanguageCode): Promise<void> {
    try {
      await this.language.choose(language);
    } catch {
      this.segmented().reset();
      await this.overlays.notify(this.problemTexts.describe(downloadProblem()));
    }
  }
}
