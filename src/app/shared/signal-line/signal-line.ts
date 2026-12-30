import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { OFFLINE_COPY } from '../../core/device/offline-copy';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';

/** Says that a page comes from the phone and may be old. */
@Component({
  selector: 'app-signal-line',
  template: ` <p class="numeric" role="status">{{ text() }}</p> `,
  styleUrl: './signal-line.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignalLine {
  private readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly copy = inject(OFFLINE_COPY);

  protected readonly text = computed(() => {
    const asOf = this.copy?.asOf();
    if (asOf === undefined) {
      return '';
    }
    const moment = new Date(asOf).toISOString();
    return this.formats.dayOf(moment) === this.formats.day(this.formats.today())
      ? this.t('offline.today', { time: this.formats.time(moment) })
      : this.t('offline.earlier', { moment: this.formats.moment(moment) });
  });
}
