import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom, forkJoin } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { CustomersApi } from '../../core/api/customers-api';
import { loader } from '../../core/api/loader';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Texts } from '../../core/i18n/texts';
import { PAGE_SIZE } from '../../core/layout/list-address';
import { ListSearches } from '../../core/layout/list-searches';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { required, toLine } from '../../shared/forms/validators';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { VehicleRows } from '../../shared/vehicle-rows/vehicle-rows';
import { CustomerDownload } from './customer-download';

/**
 * Says what goes with a customer and what does not, and erases them. The name shows that
 * it is the right customer, and the password that it is the right person.
 */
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
    Revealable,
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

  protected readonly session = inject(Session);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly customersApi = inject(CustomersApi);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly searches = inject(ListSearches);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly erasure = loader(this.id, (id) =>
    forkJoin({
      customer: this.customersApi.get(id),
      vehicles: this.vehiclesApi.list({ customerId: id, page: 0, size: PAGE_SIZE }),
      counts: this.customersApi.erasure(id),
    }),
  );
  protected readonly back = computed(() => ({
    address: `/customers/${this.id()}`,
    name: this.t('customer.title'),
  }));
  /** What goes, besides the vehicles that are listed one by one. */
  protected readonly goes = computed(() => {
    const { vehicles, serviceRecords, attachments } = this.erasure.data()?.counts ?? {};
    const lines = [this.t('erase.person')];
    if (!vehicles) {
      return lines;
    }
    const { count } = this.texts;
    if (serviceRecords) {
      lines.push(this.t('erase.jobs', { jobs: count('count.jobs', serviceRecords) }));
    }
    if (attachments) {
      lines.push(this.t('erase.files', { files: count('count.files', attachments) }));
    }
    lines.push(this.t('erase.links'));
    lines.push(count('count.vehicles', vehicles));
    return lines;
  });

  /** The limit of a day. Nobody can wait for it in front of the page. */
  protected readonly explained = computed(() => ({ RATE_LIMITED: this.t('erase.enoughToday') }));
  protected readonly nameMessages: FieldMessages = { INVALID_VALUE: 'erase.nameDiffers' };
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [required, (control: AbstractControl<string>) => this.nameRule(control)]],
    currentPassword: ['', required],
  });

  constructor() {
    inject(UnsavedChanges).watch(this.form);
  }

  protected readonly erase: Work = async (stillOpen) => {
    const { currentPassword } = this.form.getRawValue();
    await firstValueFrom(this.customersApi.erase(this.id(), { currentPassword }));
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
