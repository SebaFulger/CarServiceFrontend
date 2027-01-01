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
import { RouterLink } from '@angular/router';
import { firstValueFrom, forkJoin } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { MessagesApi } from '../../core/api/messages-api';
import { NoticeKind, OpeningHours, Weekday } from '../../core/api/models';
import { toProblem } from '../../core/api/problem';
import { ShopApi } from '../../core/api/shop-api';
import { WEEKDAYS, weekOf } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { codeOf } from '../../core/i18n/language';
import { NOTICE_TEXTS } from '../../core/i18n/notice-texts';
import { TextKey } from '../../core/i18n/text-key';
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
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';

/** What a day begins with that was closed until now. */
const USUAL = { opens: '08:00', closes: '17:00' };

/** What customers can be told about, in the order of the page. */
const NOTICES = [
  { id: 'APPOINTMENT', when: 'notices.whenAppointment' },
  { id: 'INSPECTION', when: 'notices.whenPaper' },
  { id: 'INSURANCE', when: 'notices.whenPaper' },
  { id: 'ROAD_TAX', when: 'notices.whenPaper' },
  { id: 'MAINTENANCE', when: 'notices.whenMaintenance' },
] as const satisfies readonly { id: NoticeKind; when: TextKey }[];

/**
 * When the shop is open, and what it writes to its customers. A closed day is not sent, and that is how the API knows.
 * Below each kind of message stands what a customer gets, because it is written in the name of the shop.
 */
@Component({
  selector: 'app-settings-form',
  imports: [
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    Notice,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    RouterLink,
    SaveForm,
    TimeControl,
  ],
  templateUrl: './settings-form.html',
  styleUrl: './settings-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsForm {
  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly shopApi = inject(ShopApi);
  private readonly messagesApi = inject(MessagesApi);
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
  private readonly notices = this.builder.group({
    APPOINTMENT: false,
    INSPECTION: false,
    INSURANCE: false,
    ROAD_TAX: false,
    MAINTENANCE: false,
  });
  protected readonly form = this.builder.group({ openingHours: this.days, notices: this.notices });
  /** The days that are open, in the order of the lines. */
  protected readonly open = signal<readonly boolean[]>([]);
  protected readonly names = computed(() => {
    const anyWeek = weekOf(this.formats.today());
    return anyWeek.map((day) => this.formats.weekday(day, 'long'));
  });

  protected readonly known = loader(
    () => 'settings',
    () => forkJoin({ settings: this.shopApi.settings(), shop: this.shopApi.get() }),
  );
  /** In the words of the server, because an owner agrees to what really is sent. */
  protected readonly examples = loader(
    () => 'examples',
    () => this.messagesApi.examples(),
  );
  /** A customer reads the language of the shop, whatever the owner has on the screen. */
  protected readonly language = computed(() => codeOf(this.known.data()?.shop.language ?? 'RO'));
  protected readonly kinds = computed(() => {
    const items = this.examples.data()?.items ?? [];
    return NOTICES.map((notice) => ({
      ...notice,
      name: NOTICE_TEXTS[notice.id],
      messages: items.filter((message) => message.notice === notice.id),
    }));
  });
  /** One is enough: of the others only the sentence is different. */
  protected readonly email = computed(() =>
    this.examples.data()?.items.find(({ notice }) => notice === 'INSPECTION'),
  );
  /** How many SMS are used, and until when they are counted. A new shop has fewer, for its first days. */
  protected readonly usage = computed(() => {
    const sms = this.known.data()?.settings.sms;
    return sms === undefined || sms.limit === 0
      ? undefined
      : {
          used: this.formats.whole(sms.used),
          limit: this.formats.whole(sms.limit),
          day: this.formats.day(sms.countedUntil),
        };
  });
  protected readonly smsUsedUp = computed(() => {
    const sms = this.known.data()?.settings.sms;
    return sms !== undefined && sms.available && sms.used >= sms.limit;
  });
  /** Somebody may have deleted or changed the number of the shop meanwhile. */
  private readonly noticesRefused = signal(false);
  protected readonly explained = computed(() =>
    this.noticesRefused() ? { VALIDATION_FAILED: this.t('notices.phoneRefused') } : {},
  );
  protected readonly back = computed(
    () => this.waysBack.toOverview() ?? { address: '/shop', name: this.t('shop.title') },
  );

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    effect(() => {
      const known = this.known.data();
      if (known !== undefined) {
        untracked(() => {
          this.fill(known.settings.openingHours);
          const canBeCalled =
            known.shop.phone !== undefined && known.settings.barrier !== 'PREMIUM_NUMBER';
          this.fillNotices(known.settings.notices, canBeCalled);
        });
      }
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const settings = this.known.data()?.settings;
    if (settings === undefined) {
      return;
    }
    const notices = this.notices.getRawValue();
    try {
      await firstValueFrom(
        this.shopApi.updateSettings({
          openingHours: this.days.controls
            .filter(({ enabled }) => enabled)
            .map((line) => line.getRawValue()),
          notices: NOTICES.map(({ id }) => id).filter((id) => notices[id]),
          version: settings.version,
        }),
      );
    } catch (error) {
      const { fieldErrors } = toProblem(error);
      this.noticesRefused.set(fieldErrors.some(({ field }) => field === 'notices'));
      throw error;
    }
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(this.back().address, { replaceUrl: true });
    }
    await this.overlays.notify(this.t('settings.saved'));
  };

  protected reload(): void {
    this.known.reload();
  }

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

  /** Whoever gets a message has to be able to call, for no more than usual. What is on already can still be switched off. */
  private fillNotices(chosen: readonly NoticeKind[], canBeCalled: boolean): void {
    for (const { id } of NOTICES) {
      const box = this.notices.controls[id];
      box.reset(chosen.includes(id));
      if (canBeCalled || box.value) {
        box.enable();
      } else {
        box.disable();
      }
    }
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
