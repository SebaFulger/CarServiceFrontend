import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, chevronUpOutline } from 'ionicons/icons';
import { debounceTime, firstValueFrom } from 'rxjs';
import { Work } from '../../core/api/attempt';
import { CustomersApi } from '../../core/api/customers-api';
import { loader } from '../../core/api/loader';
import { CreateVehicleRequest, Customer, Fuel, Vehicle } from '../../core/api/models';
import { Repeatable } from '../../core/api/request-key';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { ListSearches } from '../../core/layout/list-searches';
import { UnsavedChanges } from '../../core/layout/unsaved-changes';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { WaysBack } from '../../core/layout/ways-back';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { DayControl } from '../../shared/forms/day-control';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { FormSkeleton } from '../../shared/forms/form-skeleton';
import { kilometresRule, readKilometres, tidy } from '../../shared/forms/numbers';
import { SaveForm } from '../../shared/forms/save-form';
import {
  maxLength,
  maxTextLength,
  reason,
  required,
  toLine,
  toOptionalLine,
} from '../../shared/forms/validators';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { formatPlate, readPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { Scannable } from '../../shared/scan/scannable';
import { SEARCH_PAUSE_MS } from '../../shared/search-field/search-limits';
import { CustomerChoice } from './customer-choice';
import { CustomerFields } from './customer-fields';
import { FUEL_TEXTS } from '../../core/i18n/fuel-texts';
import { plateRule, readVin, vinRule, yearRule } from './vehicle-rules';

/** The days until which the papers of a car are good. */
const PAPERS = [
  { name: 'inspectionExpiresOn', text: 'vehicle.inspection' },
  { name: 'insuranceExpiresOn', text: 'vehicle.insurance' },
  { name: 'roadTaxExpiresOn', text: 'vehicle.roadTax' },
] as const;

/**
 * Adds a vehicle, or changes the one in the address. A car that has just come in needs its plate, make,
 * model and customer. On a phone everything else waits behind a button.
 */
@Component({
  selector: 'app-vehicle-form',
  imports: [
    CustomerFields,
    DayControl,
    Field,
    FieldControl,
    FormActions,
    FormSkeleton,
    IonIcon,
    Page,
    Plate,
    ProblemMessage,
    ReactiveFormsModule,
    RouterLink,
    SaveForm,
    Scannable,
  ],
  templateUrl: './vehicle-form.html',
  styleUrl: './vehicle-form.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VehicleForm {
  /** Left out for a new vehicle. */
  readonly id = input<string>();
  /** Set if someone searched for a plate that is not here yet. */
  readonly fromSearch = input<string>();
  /** The customer whose page this was opened from. */
  readonly customerId = input<string>();

  protected readonly t = inject(Texts).t;
  protected readonly wide = inject(Viewport).wide;
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly customersApi = inject(CustomersApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);
  private readonly waysBack = inject(WaysBack);
  private readonly searches = inject(ListSearches);
  private readonly formats = inject(Formats);
  private readonly session = inject(Session);

  protected readonly papers = PAPERS;
  protected readonly fuels = Object.keys(FUEL_TEXTS) as Fuel[];
  protected readonly fuelTexts = FUEL_TEXTS;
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
  protected readonly mileageMessages: FieldMessages = {
    INVALID_FORMAT: 'workForm.mileageFormat',
    OUT_OF_RANGE: 'workForm.mileageRange',
    OUT_OF_ORDER: 'vehicleForm.mileageLower',
  };
  protected readonly reasonMessages: FieldMessages = { TOO_SHORT: 'mileage.reasonShort' };
  protected readonly dayMessages: FieldMessages = {
    INVALID_FORMAT: 'workForm.dateFormat',
    OUT_OF_RANGE: 'workForm.dateRange',
  };

  protected readonly vehicle = loader(this.id, (id) => this.vehiclesApi.get(id));

  protected readonly choice = new CustomerChoice();
  private readonly builder = inject(NonNullableFormBuilder);
  /** Everything that can wait. */
  private readonly details = {
    vin: this.builder.control('', [maxLength(25), vinRule]),
    year: this.builder.control(
      '',
      yearRule(() => this.formats.today()),
    ),
    mileageKm: this.builder.control('', [
      kilometresRule,
      ({ value }: AbstractControl<string>) =>
        this.goesDown(value) && !this.session.isOwner() ? { OUT_OF_ORDER: true } : null,
    ]),
    mileageOverrideReason: this.builder.control('', [
      reason,
      (control: AbstractControl<string>) => (this.reasonDue() ? required(control) : null),
    ]),
    fuel: this.builder.control<Fuel | ''>(''),
    engine: this.builder.control('', maxLength(60)),
    colour: this.builder.control('', maxLength(40)),
    inspectionExpiresOn: this.builder.control(''),
    insuranceExpiresOn: this.builder.control(''),
    roadTaxExpiresOn: this.builder.control(''),
    notes: this.builder.control('', maxTextLength(2000)),
  };
  protected readonly form = this.builder.group({
    licensePlate: ['', [required, maxLength(20), plateRule]],
    brand: ['', [required, maxLength(60)]],
    model: ['', [required, maxLength(60)]],
    ...this.choice.controls,
    ...this.details,
  });
  /** Fewer kilometres than so far, or none any more, take a reason and an owner to give it. */
  protected readonly reasonNeeded = signal(false);
  /** On a phone. Whoever corrects a car has most likely come for one of the details. */
  protected readonly detailsOpen = signal(false);

  protected readonly customer = loader(this.customerId, (id) => this.customersApi.get(id));
  /** What this page cannot do without: the car to correct, or the customer it was opened from. */
  protected readonly subject = computed(() =>
    this.id() === undefined ? this.customer : this.vehicle,
  );
  protected readonly ready = computed(
    () =>
      this.subject().data() !== undefined ||
      (this.id() === undefined && this.customerId() === undefined),
  );

  private readonly typedVin = toSignal(
    this.details.vin.valueChanges.pipe(debounceTime(SEARCH_PAUSE_MS)),
    { initialValue: '' },
  );
  /** What a new VIN says. Only a help: if it fails, saving finds out the same. */
  protected readonly vinCheck = loader(
    () => {
      const vin = readVin(this.typedVin());
      return vin === this.vehicle.data()?.vin ? undefined : vin;
    },
    (vin) => this.vehiclesApi.checkVin(vin),
  );
  protected readonly vinHint = computed(() => {
    const brand = this.vinCheck.data()?.brand;
    return brand === undefined
      ? this.t('vehicleForm.vinHint')
      : this.t('vehicleForm.vinBrand', { brand });
  });

  protected readonly back = computed(() => {
    const id = this.id();
    const customerId = this.customerId();
    if (id !== undefined) {
      return { address: `/vehicles/${id}`, name: this.t('vehicle.title') };
    }
    return (
      this.waysBack.toOverview() ??
      (customerId === undefined
        ? { address: this.visits.lastAddressOf('/vehicles'), name: this.t('vehicles.title') }
        : { address: `/customers/${customerId}`, name: this.t('customer.title') })
    );
  });

  private readonly creation = new Repeatable<CreateVehicleRequest>();

  constructor() {
    addIcons({ chevronDownOutline, chevronUpOutline });
    inject(UnsavedChanges).watch(this.form);
    effect(() => {
      const vehicle = this.vehicle.data();
      const customer = this.customer.data();
      // Nothing else may fill the form again, such as another language for the numbers.
      untracked(() => {
        if (vehicle !== undefined) {
          this.fill(vehicle);
        } else if (this.id() === undefined) {
          this.start(customer);
        }
      });
    });
    effect(() => {
      const brand = this.vinCheck.data()?.brand;
      const control = this.form.controls.brand;
      if (brand !== undefined && control.value.trim() === '') {
        control.setValue(brand);
        control.markAsDirty();
      }
    });
    this.details.mileageOverrideReason.statusChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.reasonNeeded.set(this.reasonDue());
    });
    this.form.statusChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      // A mistake must not hide behind the button.
      if (Object.values(this.details).some((control) => control.invalid)) {
        this.detailsOpen.set(true);
      }
    });
  }

  protected readonly save: Work = async (stillOpen) => {
    const vehicle = this.vehicle.data();
    const request = this.request();
    const saved = await (vehicle === undefined
      ? this.create(request)
      : firstValueFrom(
          this.vehiclesApi.update(vehicle.id, {
            ...request,
            mileageOverrideReason: this.reasonNeeded()
              ? toLine(this.details.mileageOverrideReason.value)
              : undefined,
            version: vehicle.version,
          }),
        ));
    this.form.markAsPristine();
    if (stillOpen()) {
      await this.visits.returnTo(`/vehicles/${saved.id}`, { replaceUrl: true });
    } else {
      // Those who stay see it on the page of the car.
      const plate = formatPlate(saved.licensePlate);
      await this.overlays.notify(this.t('vehicleForm.saved', { plate }));
    }
  };

  /** The person sees what the phone has read, and saves it or changes it like anything they have typed. */
  protected scanned(control: FormControl<string>, text: string): void {
    control.setValue(text);
    control.markAsDirty();
    control.markAsTouched();
  }

  /** The first digits of any number are fewer kilometres, so the reason waits for the whole of it. */
  protected mileageTyped(): void {
    const { mileageKm, mileageOverrideReason } = this.details;
    tidy(mileageKm, readKilometres(mileageKm.value), (value) => this.formats.whole(value));
    mileageOverrideReason.updateValueAndValidity();
  }

  /** Leaving a known mileage out counts as well, or two changes would do what one may not. */
  private goesDown(typed: string): boolean {
    const known = this.vehicle.data()?.mileageKm;
    const mileage = readKilometres(typed);
    const lower = 'value' in mileage ? known !== undefined && mileage.value < known : false;
    return lower || (known !== undefined && typed.trim() === '');
  }

  private reasonDue(): boolean {
    // A new car has nothing to compare with, and its fields are still being made when this is first asked.
    const correcting = this.vehicle.data() !== undefined;
    return correcting && this.session.isOwner() && this.goesDown(this.details.mileageKm.value);
  }

  private async create(request: CreateVehicleRequest): Promise<Vehicle> {
    const customerId = await this.choice.save();
    return this.creation.send({ ...request, customerId }, (body, key) =>
      this.vehiclesApi.create(body, key),
    );
  }

  private start(customer: Customer | undefined): void {
    const licensePlate = this.fromSearch() && readPlate(this.searches.vehicles());
    this.form.reset({ licensePlate, customer: customer ?? null });
  }

  private fill({ mileageKm, year, ...vehicle }: Vehicle): void {
    this.form.reset({
      ...vehicle,
      customer: null,
      licensePlate: formatPlate(vehicle.licensePlate),
      year: year?.toString(),
      mileageKm: mileageKm === undefined ? '' : this.formats.whole(mileageKm),
    });
    this.detailsOpen.set(true);
  }

  private request(): CreateVehicleRequest {
    const typed = this.form.getRawValue();
    const mileage = readKilometres(typed.mileageKm);
    return {
      licensePlate: toLine(typed.licensePlate),
      brand: toLine(typed.brand),
      model: toLine(typed.model),
      vin: toOptionalLine(typed.vin),
      year: typed.year.trim() === '' ? undefined : Number(typed.year),
      mileageKm: 'value' in mileage ? mileage.value : undefined,
      fuel: typed.fuel || undefined,
      engine: toOptionalLine(typed.engine),
      colour: toOptionalLine(typed.colour),
      inspectionExpiresOn: typed.inspectionExpiresOn || undefined,
      insuranceExpiresOn: typed.insuranceExpiresOn || undefined,
      roadTaxExpiresOn: typed.roadTaxExpiresOn || undefined,
      notes: typed.notes.trim() || undefined,
    };
  }
}
