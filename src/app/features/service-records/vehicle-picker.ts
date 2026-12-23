import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { debounceTime } from 'rxjs';
import { loader } from '../../core/api/loader';
import { Vehicle, VehicleQuery, VehicleSummary } from '../../core/api/models';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { toOptionalLine } from '../../shared/forms/validators';
import { Plate } from '../../shared/plate/plate';
import { MAX_SEARCH_LENGTH, SEARCH_PAUSE_MS } from '../../shared/search-field/search-limits';

const CHOICES = 8;

/**
 * Finds a car by plate, customer or phone. Before anything is typed it offers the newest cars, because
 * the one that needs a work order has often just been added. Follows the ARIA combobox pattern.
 */
@Component({
  selector: 'app-vehicle-picker',
  imports: [FieldControl, Plate],
  templateUrl: './vehicle-picker.html',
  styleUrl: './vehicle-picker.css',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: VehiclePicker, multi: true }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VehiclePicker implements ControlValueAccessor {
  protected readonly field = inject(Field);
  protected readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly problemTexts = inject(ProblemTexts);
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly injector = inject(Injector);

  protected readonly maxLength = MAX_SEARCH_LENGTH;
  protected readonly listId = `${this.field.id}-list`;
  protected readonly chosen = signal<VehicleSummary | null>(null);
  protected readonly open = signal(false);
  protected readonly text = signal('');

  private readonly search = toSignal(toObservable(this.text).pipe(debounceTime(SEARCH_PAUSE_MS)), {
    initialValue: '',
  });
  private readonly found = loader(
    (): VehicleQuery | undefined =>
      this.open()
        ? {
            q: toOptionalLine(this.search()),
            sort: 'CREATED_AT',
            direction: 'DESC',
            page: 0,
            size: CHOICES,
          }
        : undefined,
    (query) => this.vehiclesApi.list(query),
    { keepPrevious: true },
  );
  protected readonly vehicles = computed(() => this.found.data()?.items ?? []);
  /** The option that the arrow keys have reached. It means nothing in a new list. */
  protected readonly active = linkedSignal<readonly Vehicle[], number | undefined>({
    source: this.vehicles,
    computation: () => undefined,
  });

  /** Read out in any case, and shown when there is nothing to choose from. */
  protected readonly status = computed(() => {
    const problem = this.found.problem();
    if (!this.open()) {
      return '';
    }
    if (problem !== undefined) {
      return this.problemTexts.describe(problem);
    }
    if (this.found.loading()) {
      return this.t('vehiclePicker.searching');
    }
    const count = this.vehicles().length;
    return count === 0
      ? this.t('vehiclePicker.none')
      : this.t('vehiclePicker.found', { vehicles: this.texts.count('count.vehicles', count) });
  });

  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  private readonly changeButton = viewChild<ElementRef<HTMLButtonElement>>('changeButton');
  private tellForm: (vehicle: VehicleSummary | null) => void = () => undefined;
  protected left: () => void = () => undefined;

  writeValue(vehicle: VehicleSummary | null): void {
    this.chosen.set(vehicle);
  }

  registerOnChange(tell: (vehicle: VehicleSummary | null) => void): void {
    this.tellForm = tell;
  }

  registerOnTouched(tell: () => void): void {
    this.left = tell;
  }

  protected type(text: string): void {
    this.text.set(text);
    this.active.set(undefined);
    this.open.set(true);
  }

  protected close(): void {
    this.open.set(false);
    this.active.set(undefined);
  }

  protected press(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        this.step(event.key === 'ArrowDown' ? 1 : -1);
        break;
      case 'Enter': {
        // Enter must not send the form while the car is still being looked for.
        event.preventDefault();
        const vehicle = this.meant();
        if (this.open() && vehicle !== undefined) {
          this.choose(vehicle);
        }
        break;
      }
      case 'Escape':
        this.close();
        break;
    }
  }

  protected choose({ id, licensePlate, brand, model }: Vehicle): void {
    this.set({ id, licensePlate, brand, model });
    this.close();
    this.focus(() => this.changeButton());
  }

  protected change(): void {
    this.set(null);
    this.text.set('');
    this.focus(() => this.box());
  }

  protected optionId(index: number): string {
    return `${this.listId}-${index}`;
  }

  /** The option under the arrow keys, or the only one, as long as it answers what is typed. */
  private meant(): Vehicle | undefined {
    const active = this.active();
    const vehicles = this.vehicles();
    if (active !== undefined) {
      return vehicles[active];
    }
    const answered = !this.found.loading() && this.search() === this.text();
    return answered && vehicles.length === 1 ? vehicles[0] : undefined;
  }

  private set(vehicle: VehicleSummary | null): void {
    this.chosen.set(vehicle);
    this.tellForm(vehicle);
  }

  private step(by: 1 | -1): void {
    this.open.set(true);
    const count = this.vehicles().length;
    if (count > 0) {
      const start = by === 1 ? -1 : count;
      const next = ((this.active() ?? start) + by + count) % count;
      this.active.set(next);
      document.getElementById(this.optionId(next))?.scrollIntoView({ block: 'nearest' });
    }
  }

  /** What had the focus has just been replaced by something else. */
  private focus(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}
