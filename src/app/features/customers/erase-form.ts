import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { CustomersApi } from '../../core/api/customers-api';
import { loader } from '../../core/api/loader';
import { Texts } from '../../core/i18n/texts';
import { ListSearches } from '../../core/layout/list-searches';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { SaveForm } from '../../shared/forms/save-form';
import { required, toLine } from '../../shared/forms/validators';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { VehicleRows } from '../../shared/vehicle-rows/vehicle-rows';
import { CustomerDownload } from './customer-download';
import { Erasures } from './erasure';

/** Says what goes with a customer and what does not, and erases them once their name has been typed. */
@Component({
  selector: 'app-erase-form',
  imports: [
    CustomerDownload,
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    Page,
    ProblemMessage,
    ReactiveFormsModule,
    RouterLink,
    SaveForm,
    VehicleRows,
  ],
  templateUrl: './erase-form.html',
  styleUrl: './erase-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EraseForm {
  readonly id = input.required<string>();

  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly customersApi = inject(CustomersApi);
  private readonly erasures = inject(Erasures);
  private readonly searches = inject(ListSearches);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly erasure = loader(this.id, (id) => this.erasures.of(id));
  protected readonly back = computed(() => ({
    address: `/customers/${this.id()}`,
    name: this.t('customer.title'),
  }));
  /** What goes, besides the vehicles that are listed one by one. */
  protected readonly goes = computed(() => {
    const { vehicles, amount } = this.erasure.data() ?? {};
    const lines = [this.t('erase.person')];
    if (!vehicles?.totalItems) {
      return lines;
    }
    const { count } = this.texts;
    if (amount === undefined) {
      lines.push(this.t('erase.countless'));
    }
    if (amount?.jobs) {
      lines.push(this.t('erase.jobs', { jobs: count('count.jobs', amount.jobs) }));
    }
    if (amount?.files) {
      lines.push(this.t('erase.files', { files: count('count.files', amount.files) }));
    }
    lines.push(this.t('erase.links'));
    lines.push(count('count.vehicles', vehicles.totalItems));
    return lines;
  });

  protected readonly nameMessages: FieldMessages = { INVALID_VALUE: 'erase.nameDiffers' };
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [required, (control: AbstractControl<string>) => this.nameRule(control)]],
  });

  constructor() {
    inject(UnsavedChanges).watch(this.form);
  }

  protected readonly erase: Work = async (stillOpen) => {
    await firstValueFrom(this.customersApi.erase(this.id()));
    this.form.markAsPristine();
    this.searches.forget();
    if (stillOpen()) {
      await this.visits.returnTo('/customers', { replaceUrl: true });
    }
    await this.overlays.notify(this.t('erase.done'));
  };

  private nameRule({ value }: AbstractControl<string>) {
    const name = this.erasure.data()?.customer.name ?? '';
    return value.trim() === '' || plain(value) === plain(name) ? null : { INVALID_VALUE: true };
  }
}

/** Many type without diacritics or capitals. It is about the right customer, not about spelling. */
function plain(name: string): string {
  return toLine(name).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
