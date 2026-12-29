import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { distinctUntilChanged, firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { ChangeVehicleCustomerRequest } from '../../core/api/models';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControlGroup } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { SaveForm } from '../../shared/forms/save-form';
import { required } from '../../shared/forms/validators';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { CustomerChoice } from './customer-choice';
import { CustomerFields } from './customer-fields';

type Mode = ChangeVehicleCustomerRequest['mode'];

/** What it means for the work done so far is said with each, because it cannot be seen from here. */
const MODES = [
  { value: 'TRANSFER', text: 'owner.transfer', about: 'owner.transferAbout' },
  { value: 'CORRECTION', text: 'owner.correction', about: 'owner.correctionAbout' },
] as const;

/**
 * Gives a car another owner. People have to say why, and nothing is chosen for them: after a sale the old
 * work stays with the old owner, after a mistake it does not. The first owner gets it either way.
 */
@Component({
  selector: 'app-owner-form',
  imports: [
    CustomerFields,
    Field,
    FieldControlGroup,
    FormActions,
    FormSkeleton,
    Page,
    Plate,
    ProblemMessage,
    ReactiveFormsModule,
    RouterLink,
    SaveForm,
  ],
  templateUrl: './owner-form.html',
  styleUrl: './owner-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerForm {
  readonly id = input.required<string>();

  protected readonly t = inject(Texts).t;
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly modes = MODES;
  protected readonly modeMessages: FieldMessages = { REQUIRED: 'owner.whatMissing' };

  protected readonly vehicle = loader(this.id, (id) => this.vehiclesApi.get(id));
  protected readonly choice = new CustomerChoice((chosen) => {
    if (chosen === null) {
      return { REQUIRED: true };
    }
    return chosen.id === this.vehicle.data()?.customer?.id ? { TAKEN: true } : null;
  });
  private readonly builder = inject(NonNullableFormBuilder);
  protected readonly form = this.builder.group({
    mode: this.builder.control<Mode | ''>('', required),
    ...this.choice.controls,
    unknown: false,
  });
  private readonly mode = toSignal(this.form.controls.mode.valueChanges, { initialValue: '' });

  /** Without an owner so far there is nothing to ask. */
  protected readonly first = computed(() => this.vehicle.data()?.customer === undefined);
  protected readonly heading = computed(() =>
    this.vehicle.data() !== undefined && this.first()
      ? this.t('owner.firstTitle')
      : this.t('owner.title'),
  );
  protected readonly label = computed(() => {
    if (this.first()) {
      return this.t('owner.first');
    }
    return this.mode() === 'CORRECTION' ? this.t('owner.right') : this.t('owner.next');
  });
  /** A sale leaves past work alone. Anything else reaches it, and a bill is changed only by an owner. */
  protected readonly forbidden = computed(() => {
    if (this.mode() !== 'CORRECTION') {
      return undefined;
    }
    return this.first() ? this.t('owner.invoicedFirst') : this.t('owner.invoiced');
  });
  protected readonly back = computed(() => ({
    address: `/vehicles/${this.id()}`,
    name: this.t('vehicle.title'),
  }));

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    effect(() => {
      if (this.vehicle.data() !== undefined) {
        const mode = this.first() ? 'CORRECTION' : '';
        untracked(() => {
          this.form.reset({ mode });
          this.choice.pick();
        });
      }
    });
    // Sending the form checks every control again, which repeats the last value.
    this.form.controls.unknown.valueChanges
      .pipe(distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((unknown) => {
        if (unknown) {
          this.choice.skip();
        } else {
          this.choice.pick();
        }
      });
  }

  protected readonly save: Work = async (stillOpen) => {
    const vehicle = this.vehicle.data();
    const mode = this.form.controls.mode.value;
    if (vehicle === undefined || mode === '') {
      return;
    }
    const customerId = await this.choice.save();
    const saved = await firstValueFrom(
      this.vehiclesApi.changeCustomer(vehicle.id, { customerId, mode, version: vehicle.version }),
    );
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(this.back().address, { replaceUrl: true });
    }
    const plate = formatPlate(saved.licensePlate);
    const name = saved.customer?.name;
    await this.overlays.notify(
      name === undefined
        ? this.t('owner.savedUnknown', { plate })
        : this.t('owner.saved', { plate, name }),
    );
  };
}
