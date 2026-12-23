import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { ShopApi } from '../../core/api/shop-api';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { SaveForm } from '../../shared/forms/save-form';
import { maxLength, phone, required, toLine, toOptionalLine } from '../../shared/forms/validators';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';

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
  private readonly shopApi = inject(ShopApi);
  private readonly session = inject(Session);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly phoneMessages: FieldMessages = { INVALID_FORMAT: 'field.phone' };
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [required, maxLength(120)]],
    taxId: ['', maxLength(20)],
    phone: ['', phone],
    address: ['', maxLength(200)],
    city: ['', maxLength(80)],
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
        this.form.reset(shop);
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
        version: shop.version,
      }),
    );
    // The menu shows the name and city. The change is saved even if they cannot be loaded right now.
    await this.session.reloadUser().catch(() => undefined);
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo('/shop', { replaceUrl: true });
    }
    await this.overlays.notify(this.t('shop.saved'));
  };
}
