import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { OpeningHours, Weekday } from '../../core/api/models';
import { ShopApi } from '../../core/api/shop-api';
import { WEEKDAYS, weekOf } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { WaysBack } from '../../core/layout/ways-back';
import { Overlays } from '../../core/overlays/overlays';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { SaveForm } from '../../shared/forms/save-form';
import { TimeControl } from '../../shared/forms/time-control';
import { required } from '../../shared/forms/validators';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';

/** What a day begins with that was closed until now. */
const USUAL = { opens: '08:00', closes: '17:00' };

/** When the shop is open. A closed day is not sent, and that is how the API knows. */
@Component({
  selector: 'app-hours-form',
  imports: [
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    SaveForm,
    TimeControl,
  ],
  templateUrl: './hours-form.html',
  styleUrl: './hours-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HoursForm {
  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly shopApi = inject(ShopApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);
  private readonly waysBack = inject(WaysBack);

  protected readonly opensMessages: FieldMessages = { INVALID_FORMAT: 'hours.timeFormat' };
  protected readonly closesMessages: FieldMessages = {
    INVALID_FORMAT: 'hours.timeFormat',
    OUT_OF_RANGE: 'hours.order',
  };

  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly days = this.builder.array(WEEKDAYS.map((weekday) => this.line(weekday)));
  protected readonly form = this.builder.group({ openingHours: this.days });
  /** The days that are open, in the order of the lines. */
  protected readonly open = signal<readonly boolean[]>([]);
  protected readonly names = computed(() => {
    const anyWeek = weekOf(this.formats.today());
    return anyWeek.map((day) => this.formats.weekday(day, 'long'));
  });

  protected readonly settings = loader(
    () => 'settings',
    () => this.shopApi.settings(),
  );
  protected readonly back = computed(
    () => this.waysBack.toOverview() ?? { address: '/shop', name: this.t('shop.title') },
  );

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    effect(() => {
      const settings = this.settings.data();
      if (settings !== undefined) {
        untracked(() => {
          this.fill(settings.openingHours);
        });
      }
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const settings = this.settings.data();
    if (settings === undefined) {
      return;
    }
    await firstValueFrom(
      this.shopApi.updateSettings({
        openingHours: this.days.controls
          .filter(({ enabled }) => enabled)
          .map((line) => line.getRawValue()),
        // The API clears what is left out.
        notices: settings.notices,
        version: settings.version,
      }),
    );
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(this.back().address, { replaceUrl: true });
    }
    await this.overlays.notify(this.t('hours.saved'));
  };

  protected turn(index: number, isOpen: boolean): void {
    const line = this.days.at(index);
    if (isOpen) {
      line.enable();
    } else {
      line.disable();
    }
    line.markAsDirty();
    this.lookAgain();
  }

  /** The mistake is then in the other field, which nobody may have touched. */
  protected opensTyped(index: number): void {
    const { closes } = this.days.at(index).controls;
    closes.markAsTouched();
    closes.markAsDirty();
    closes.updateValueAndValidity();
  }

  private fill(hours: readonly OpeningHours[]): void {
    this.days.controls.forEach((line, index) => {
      const weekday = WEEKDAYS[index];
      const known = hours.find((entry) => entry.weekday === weekday);
      line.reset({ weekday, ...USUAL, ...known });
      if (known === undefined) {
        line.disable();
      } else {
        line.enable();
      }
    });
    this.lookAgain();
  }

  private lookAgain(): void {
    this.open.set(this.days.controls.map(({ enabled }) => enabled));
  }

  private line(weekday: Weekday) {
    return this.builder.group({
      weekday,
      opens: [USUAL.opens, required],
      closes: [
        USUAL.closes,
        [
          required,
          ({ value, parent }: AbstractControl<string>) => {
            const opens = parent?.get('opens')?.value as string | undefined;
            return value !== '' && opens !== undefined && value <= opens
              ? { OUT_OF_RANGE: true }
              : null;
          },
        ],
      ],
    });
  }
}
