import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DueVehicle } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { PhoneLink } from '../phone-link/phone-link';
import { Plate } from '../plate/plate';
import { DueItems } from './due-items';

/** A car to call about: which one, what it needs, and whom to call. What else can be done is its content. */
@Component({
  selector: 'app-due-row',
  imports: [DueItems, PhoneLink, Plate, RouterLink],
  template: `
    <a class="car" [routerLink]="['/vehicles', entry().vehicle.id]">
      <app-plate [number]="entry().vehicle.licensePlate" />
      <span>{{ entry().vehicle.brand }} {{ entry().vehicle.model }}</span>
    </a>
    <app-due-items [items]="entry().due" />
    <p class="who">
      <span>{{ entry().customer.name }}</span>
      @if (entry().customer.phone; as phone) {
        <app-phone-link class="numeric" [phone]="phone" />
      } @else {
        <span class="none">{{ t('due.noPhone') }}</span>
      }
    </p>
    <ng-content />
  `,
  styleUrl: './due-row.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DueRow {
  readonly entry = input.required<DueVehicle>();

  protected readonly t = inject(Texts).t;
}
