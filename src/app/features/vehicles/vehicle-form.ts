import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { CreateVehicleRequest } from '../../core/api/models';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { SaveForm } from '../../shared/forms/save-form';
import { maxLength, phone, required, toLine, toOptionalLine } from '../../shared/forms/validators';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { formatPlate } from '../../shared/plate/format-plate';
import { plateRule, vinRule, yearRule } from './vehicle-rules';

/** Adds a vehicle, or changes the one in the address. */
@Component({
  selector: 'app-vehicle-form',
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
  templateUrl: './vehicle-form.html',
  styleUrl: './vehicle-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VehicleForm {
  /** Left out for a new vehicle. */
  readonly id = input<string>();
  /** What someone searched for before they added the car. */
  readonly plate = input<string>();

  protected readonly t = inject(Texts).t;
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);
  private readonly formats = inject(Formats);

  protected readonly plateMessages: FieldMessages = {
    INVALID_FORMAT: 'vehicleForm.plateFormat',
    TAKEN: 'problem.plateTaken',
  };
  protected readonly vinMessages: FieldMessages = {
    INVALID_FORMAT: 'vehicleForm.vinFormat',
    TAKEN: 'problem.vinTaken',
  };
  protected readonly yearMessages: FieldMessages = {
    INVALID_FORMAT: 'vehicleForm.yearFormat',
    OUT_OF_RANGE: 'vehicleForm.yearRange',
  };
  protected readonly phoneMessages: FieldMessages = { INVALID_FORMAT: 'field.phone' };

  protected readonly form = inject(NonNullableFormBuilder).group({
    licensePlate: ['', [required, maxLength(20), plateRule]],
    brand: ['', [required, maxLength(60)]],
    model: ['', [required, maxLength(60)]],
    year: ['', yearRule(() => this.formats.today())],
    vin: ['', [maxLength(25), vinRule]],
    customerName: ['', maxLength(120)],
    customerPhone: ['', phone],
  });

  protected readonly vehicle = loader(this.id, (id) => this.vehiclesApi.get(id));

  protected readonly back = computed(() => {
    const id = this.id();
    return id === undefined
      ? { address: this.visits.lastAddressOf('/vehicles'), name: this.t('vehicles.title') }
      : { address: `/vehicles/${id}`, name: this.t('vehicle.title') };
  });

  constructor() {
    inject(UnsavedChanges).watch(this.form);
    effect(() => {
      const vehicle = this.vehicle.data();
      if (vehicle !== undefined) {
        this.form.reset({
          ...vehicle,
          licensePlate: formatPlate(vehicle.licensePlate),
          year: vehicle.year?.toString(),
        });
      } else if (this.id() === undefined) {
        this.form.reset({ licensePlate: this.plate() });
      }
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const vehicle = this.vehicle.data();
    const request = this.request();
    const saved = await firstValueFrom(
      vehicle === undefined
        ? this.vehiclesApi.create(request)
        : this.vehiclesApi.update(vehicle.id, { ...request, version: vehicle.version }),
    );
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(`/vehicles/${saved.id}`, { replaceUrl: true });
    } else {
      // Those who stay see it on the page of the car.
      const plate = formatPlate(saved.licensePlate);
      await this.overlays.notify(this.t('vehicleForm.saved', { plate }));
    }
  };

  private request(): CreateVehicleRequest {
    const typed = this.form.getRawValue();
    return {
      licensePlate: toLine(typed.licensePlate),
      brand: toLine(typed.brand),
      model: toLine(typed.model),
      year: typed.year.trim() === '' ? undefined : Number(typed.year),
      vin: toOptionalLine(typed.vin),
      customerName: toOptionalLine(typed.customerName),
      customerPhone: toOptionalLine(typed.customerPhone),
    };
  }
}
