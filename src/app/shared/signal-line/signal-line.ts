import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { APP_NOTIFICATIONS } from '../../core/device/app-notifications';
import { OFFLINE_COPY } from '../../core/device/offline-copy';
import { OUTBOX } from '../../core/device/outbox';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { everyMinute } from '../../core/layout/every-minute';
import { pathOf } from '../../core/layout/path-of';

/** Says that a page comes from the phone and may be old, and how much on the phone has yet to be sent. */
@Component({
  selector: 'app-signal-line',
  imports: [RouterLink],
  template: `
    <div class="numeric" role="status">
      @if (text(); as text) {
        <p>{{ text }}</p>
      }
      @if (waiting(); as waiting) {
        <p>
          {{ waiting }}
          @if (!here) {
            <a class="link" routerLink="/outbox">{{ t('outbox.see') }}</a>
          }
        </p>
      }
    </div>
  `,
  styleUrl: './signal-line.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignalLine {
  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly copy = inject(OFFLINE_COPY);
  private readonly notifications = inject(APP_NOTIFICATIONS);
  private readonly outbox = inject(OUTBOX);
  private readonly router = inject(Router);
  /** The line belongs to a page, which is made while the router is on its way there. */
  protected readonly here =
    pathOf((this.router.currentNavigation()?.finalUrl ?? this.router.url).toString()) === '/outbox';

  private readonly minutes = signal(0);
  protected readonly text = computed(() => {
    // After midnight the time alone would pass for one of today.
    this.minutes();
    const asOf = this.copy?.asOf();
    if (asOf === undefined) {
      return '';
    }
    const moment = new Date(asOf).toISOString();
    const age =
      this.formats.dayOf(moment) === this.formats.day(this.formats.today())
        ? this.t('offline.today', { time: this.formats.time(moment) })
        : this.t('offline.earlier', { moment: this.formats.moment(moment) });
    // Whoever has just opened "O programare s-a schimbat" would take the old time for the new one.
    return this.notifications?.copyMayBeBehind() ? `${age} ${this.t('offline.behindNews')}` : age;
  });

  protected readonly waiting = computed(() => {
    const entries = this.outbox?.entries() ?? [];
    const stopped = entries.filter(({ state }) => state === 'stopped').length;
    if (entries.length === 0) {
      return '';
    }
    const all = this.t('outbox.line', { count: entries.length });
    return stopped === 0 ? all : `${all} ${this.t('outbox.lineStopped', { count: stopped })}`;
  });

  constructor() {
    everyMinute(() => {
      this.minutes.update((count) => count + 1);
    });
  }
}
