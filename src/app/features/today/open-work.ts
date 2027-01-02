import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ServiceRecordPage } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Plate } from '../../shared/plate/plate';
import { WaitingTag } from '../../shared/waiting/waiting-tag';
import { WaitingWork } from '../../shared/waiting/waiting-work';
import { WorkStatus } from '../../shared/work-status/work-status';

/** Jobs that somebody has begun and not finished. The whole row leads to the job. */
@Component({
  selector: 'app-open-work',
  imports: [Plate, RouterLink, WaitingTag, WorkStatus],
  template: `
    <ul class="numeric">
      @for (job of jobs(); track job.id) {
        <li>
          <a [routerLink]="['/service-records', job.id]">
            <app-plate [number]="job.vehicle.licensePlate" />
            &ngsp;<span class="what">
              <span class="description">{{ job.description }}</span>
              &ngsp;<span class="meta">
                {{ formats.day(job.serviceDate) }}
                @if (withMechanic()) {
                  <span>{{ job.mechanic.fullName }}</span>
                }
                @if (job.status === 'DRAFT') {
                  <app-work-status [status]="job.status" />
                }
                @if (waitingWork.of(job.id)) {
                  <app-waiting-tag />
                }
              </span>
            </span>
          </a>
        </li>
      }
    </ul>
  `,
  styleUrl: './open-work.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenWork {
  readonly jobs = input.required<ServiceRecordPage['items']>();
  /** Named where the work of several people is in one list. */
  readonly withMechanic = input(false);

  protected readonly formats = inject(Formats);
  protected readonly waitingWork = inject(WaitingWork);
}
