import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ServiceRecord, VehicleSummary } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { Plate } from '../plate/plate';
import { WaitingTag } from '../waiting/waiting-tag';
import { WorkStatus } from '../work-status/work-status';

export type HistoryItem = Pick<
  ServiceRecord,
  'serviceDate' | 'mileageKm' | 'description' | 'total'
> &
  Partial<Pick<ServiceRecord, 'status' | 'warrantyNote'>> & {
    readonly mechanic: Pick<ServiceRecord['mechanic'], 'fullName'>;
  };

/** One piece of work in the history of a car. It adapts to the room it gets, not to the screen. */
@Component({
  selector: 'app-history-entry',
  imports: [Plate, RouterLink, WaitingTag, WorkStatus],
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
      <div class="work">
        <p>
          @if (link(); as link) {
            <a [routerLink]="link">{{ item().description }}</a>
          } @else {
            {{ item().description }}
          }
        </p>
        @if (item().warrantyNote; as warranty) {
          <span class="warranty">{{ t('work.warranty') }}: {{ warranty }}</span>
        }
        <!-- Nearly everything in a history is done, so only the rest says how far it is. -->
        @if (item().status; as status) {
          @if (status !== 'DONE') {
            <app-work-status [status]="status" />
          }
        }
        @if (waiting()) {
          <app-waiting-tag />
        }
      </div>
      <div class="end">
        <p class="who">{{ item().mechanic.fullName }}</p>
        <!-- Only the server adds up. -->
        @if (!waiting()) {
          <p class="total">{{ formats.money(item().total) }}</p>
        }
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
  /** Saved on the phone, and not on the server as it is shown. */
  readonly waiting = input(false);
  /** Where to read all of it. The whole entry leads there. */
  readonly link = input<string>();

  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
}
