import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom, forkJoin } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { CustomersApi } from '../../core/api/customers-api';
import { loader } from '../../core/api/loader';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { ShopApi } from '../../core/api/shop-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Download } from '../../shared/download/download';
import { ShopFiles } from '../../shared/download/shop-files';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { required } from '../../shared/forms/validators';
import { Page } from '../../shared/page/page';

const ONLY_THE_TOTAL = { page: 0, size: 1 };

/** Closes the shop for everyone in it. Says what follows and when, and offers the data first. */
@Component({
  selector: 'app-closing-form',
  imports: [
    Download,
    Field,
    FieldControl,
    FormActions,
    Page,
    ReactiveFormsModule,
    Revealable,
    RouterLink,
    SaveForm,
  ],
  templateUrl: './closing-form.html',
  styleUrl: './closing-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClosingForm {
  protected readonly session = inject(Session);
  protected readonly files = inject(ShopFiles);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly shopApi = inject(ShopApi);
  private readonly customersApi = inject(CustomersApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly overlays = inject(Overlays);

  protected readonly work = () => this.files.work();
  protected readonly back = computed(() => ({ address: '/shop', name: this.t('shop.title') }));

  private readonly totals = loader(
    () => 'totals',
    () =>
      forkJoin({
        active: this.customersApi.list({ ...ONLY_THE_TOTAL, archived: false }),
        archived: this.customersApi.list({ ...ONLY_THE_TOTAL, archived: true }),
        vehicles: this.vehiclesApi.list(ONLY_THE_TOTAL),
        jobs: this.recordsApi.list(ONLY_THE_TOTAL),
      }),
  );
  /** The numbers only help to see how much it is. Without them the sentence is still true. */
  protected readonly goes = computed(() => {
    const totals = this.totals.data();
    if (totals === undefined) {
      return this.t('closing.afterAll');
    }
    const { count } = this.texts;
    const { active, archived, vehicles, jobs } = totals;
    return this.t('closing.afterCounts', {
      customers: count('count.customers', active.totalItems + archived.totalItems),
      vehicles: count('count.vehicles', vehicles.totalItems),
      jobs: count('count.jobs', jobs.totalItems),
    });
  });

  protected readonly form = inject(NonNullableFormBuilder).group({
    currentPassword: ['', required],
  });

  constructor() {
    inject(UnsavedChanges).watch(this.form);
  }

  protected readonly close: Work = async () => {
    // A password manager may have filled in the password, and then one tap would be all it takes.
    const sure = await this.overlays.confirm({
      title: this.t('closing.question', { shop: this.session.shop()?.name ?? '' }),
      text: this.t('closing.questionText'),
      confirm: this.t('closing.button'),
      destructive: true,
    });
    if (!sure) {
      this.form.markAsDirty();
      return;
    }
    const { erasedAfter } = await firstValueFrom(this.shopApi.close(this.form.getRawValue()));
    // The page for signing in opens by itself, in every tab, and says until when there is a way back.
    this.session.endWithShop(erasedAfter);
  };
}
