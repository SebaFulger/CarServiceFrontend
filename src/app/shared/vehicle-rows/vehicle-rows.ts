import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Vehicle } from '../../core/api/models';
import { Plate } from '../plate/plate';

/** Cars below each other, each leading to its page. Where there is room for a table, a list has one. */
@Component({
  selector: 'app-vehicle-rows',
  imports: [Plate, RouterLink],
  template: `
    <ul>
      @for (vehicle of vehicles(); track vehicle.id) {
        <li>
          <a [routerLink]="['/vehicles', vehicle.id]">
            <app-plate [number]="vehicle.licensePlate" />
            <span class="car">
              <strong>{{ vehicle.brand }} {{ vehicle.model }}</strong>
              @if (withCustomer()) {
                <span>{{ vehicle.customer?.name }}</span>
              }
            </span>
            <span class="year numeric">{{ vehicle.year }}</span>
          </a>
        </li>
      }
    </ul>
  `,
  styleUrl: './vehicle-rows.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VehicleRows {
  readonly vehicles = input.required<readonly Vehicle[]>();
  /** Left out where all of them belong to the same one. */
  readonly withCustomer = input(false);
}
