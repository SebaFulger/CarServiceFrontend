import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { listLoader } from '../../core/api/loader';
import { Vehicle, VehicleSummary } from '../../core/api/models';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Combobox } from '../../shared/combobox/combobox';
import { FieldControl } from '../../shared/forms/field-control';
import { Plate } from '../../shared/plate/plate';
import { ShortCopy } from '../../shared/signal-line/short-copy';

/**
 * Finds a car by plate, customer or phone. Before anything is typed it offers the newest cars, because
 * the one that needs a work order has often just been added.
 */
@Component({
  selector: 'app-vehicle-picker',
  imports: [FieldControl, Plate],
  templateUrl: './vehicle-picker.html',
  styleUrls: ['../../shared/combobox/combobox.css', './vehicle-picker.css'],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: VehiclePicker, multi: true }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VehiclePicker extends Combobox<Vehicle, VehicleSummary> {
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly shortCopy = inject(ShortCopy);

  protected readonly found = listLoader(this.query, (query) => this.vehiclesApi.list(query));

  protected describe(count: number): string {
    return count === 0
      ? `${this.t('vehiclePicker.none')} ${this.shortCopy.note()}`.trimEnd()
      : this.t('picker.found', { found: this.texts.count('count.vehicles', count) });
  }

  protected take(index: number): void {
    this.choose(this.items()[index]);
  }
}
