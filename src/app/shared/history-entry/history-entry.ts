import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ServiceRecord, VehicleSummary } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Plate } from '../plate/plate';

export type HistoryItem = Pick<
  ServiceRecord,
  'serviceDate' | 'mileageKm' | 'description' | 'total'
> & { readonly mechanic: Pick<ServiceRecord['mechanic'], 'fullName'> };

/** One piece of work in the history of a car. It adapts to the room it gets, not to the screen. */
@Component({
  selector: 'app-history-entry',
  imports: [Plate, RouterLink],
  template: `
    <div class="entry numeric" [class.with-vehicle]="vehicle()">
      @if (vehicle(); as vehicle) {
        <p class="vehicle">
          <app-plate [number]="vehicle.licensePlate" />
          <span>{{ vehicle.brand }} {{ vehicle.model }}</span>
        </p>
      }
      <p class="when">
        <time [attr.datetime]="item().serviceDate">{{ formats.day(item().serviceDate) }}</time>
        <span>{{ formats.kilometres(item().mileageKm) }}</span>
      </p>
      <p class="work">
        @if (link(); as link) {
          <a [routerLink]="link">{{ item().description }}</a>
        } @else {
          {{ item().description }}
        }
      </p>
      <div class="end">
        <p class="who">{{ item().mechanic.fullName }}</p>
        <p class="total">{{ formats.money(item().total) }}</p>
      </div>
    </div>
  `,
  styleUrl: './history-entry.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HistoryEntry {
  readonly item = input.required<HistoryItem>();
  /** Named where the entries belong to different cars. */
  readonly vehicle = input<VehicleSummary>();
  /** Where to read all of it. The whole entry leads there. */
  readonly link = input<string>();

  protected readonly formats = inject(Formats);
}
