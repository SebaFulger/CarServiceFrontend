import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { ApiLanguage, Currency } from '../../core/api/models';
import { ShopApi } from '../../core/api/shop-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { amountRule, readAmount } from '../../shared/forms/numbers';
import { SaveForm } from '../../shared/forms/save-form';
import {
  email,
  maxLength,
  maxTextLength,
  phone,
  required,
  toLine,
  toOptionalLine,
} from '../../shared/forms/validators';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { CURRENCY_TEXTS, LANGUAGE_TEXTS } from './shop-texts';
import { toWebsite, websiteRule } from './website';

@Component({
  selector: 'app-shop-form',
  imports: [
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    SaveForm,
  ],
  templateUrl: './shop-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopForm {
  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly shopApi = inject(ShopApi);
  private readonly session = inject(Session);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly languages = keysOf(LANGUAGE_TEXTS);
  protected readonly languageTexts = LANGUAGE_TEXTS;
  protected readonly currencies = keysOf(CURRENCY_TEXTS);
  protected readonly currencyTexts = CURRENCY_TEXTS;
  protected readonly phoneMessages: FieldMessages = { INVALID_FORMAT: 'field.phone' };
  protected readonly emailMessages: FieldMessages = { INVALID_FORMAT: 'field.email' };
  protected readonly websiteMessages: FieldMessages = { INVALID_FORMAT: 'field.website' };
  protected readonly rateMessages: FieldMessages = {
    INVALID_FORMAT: 'shop.labourRateFormat',
    OUT_OF_RANGE: 'workForm.totalRange',
  };
  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly form = this.builder.group({
    name: ['', [required, maxLength(120)]],
    taxId: ['', maxLength(20)],
    phone: ['', phone],
    address: ['', maxLength(200)],
    city: ['', maxLength(80)],
    email: ['', [maxLength(254), email]],
    website: ['', websiteRule],
    currency: this.builder.control<Currency>('RON'),
    labourRate: ['', amountRule(() => this.formats.groupMark())],
    language: this.builder.control<ApiLanguage>('RO'),
    reportFooter: ['', maxTextLength(500)],
  });

  protected readonly shop = loader(
    () => 'shop',
    () => this.shopApi.get(),
  );
  protected readonly back = computed(() => ({ address: '/shop', name: this.t('shop.title') }));

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    effect(() => {
      const shop = this.shop.data();
      if (shop !== undefined) {
        const { labourRate } = shop;
        // Written the way the language does. Changing that later must not undo what was typed.
        untracked(() => {
          this.form.reset({
            ...shop,
            labourRate: labourRate === undefined ? '' : this.formats.amount(labourRate),
          });
        });
      }
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const shop = this.shop.data();
    if (shop === undefined) {
      return;
    }
    const typed = this.form.getRawValue();
    await firstValueFrom(
      this.shopApi.update({
        name: toLine(typed.name),
        taxId: toOptionalLine(typed.taxId),
        phone: toOptionalLine(typed.phone),
        address: toOptionalLine(typed.address),
        city: toOptionalLine(typed.city),
        email: toOptionalLine(typed.email),
        website: toWebsite(typed.website),
        currency: typed.currency,
        labourRate: this.readRate(typed.labourRate),
        language: typed.language,
        reportFooter: typed.reportFooter.trim() || undefined,
        version: shop.version,
      }),
    );
    // The menu shows the name and city, and every amount the currency. The change is saved even if they
    // cannot be loaded right now.
    await this.session.reloadUser().catch(() => undefined);
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo('/shop', { replaceUrl: true });
    }
    await this.overlays.notify(this.t('shop.saved'));
  };

  private readRate(typed: string): number | undefined {
    const reading = readAmount(typed, this.formats.groupMark());
    return 'value' in reading ? reading.value : undefined;
  }
}

function keysOf<Key extends string>(texts: Record<Key, unknown>): readonly Key[] {
  return Object.keys(texts) as Key[];
}
