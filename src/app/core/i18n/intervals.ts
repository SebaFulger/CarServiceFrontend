import { inject, Injectable } from '@angular/core';
import { MaintenanceInterval } from '../api/models';
import { Formats } from './formats';
import { Texts } from './texts';

/** Whether some work comes back by itself. A phone may still have a usual job from before there were intervals. */
export function comesBack(interval: MaintenanceInterval | undefined): boolean {
  return interval?.intervalKm !== undefined || interval?.intervalMonths !== undefined;
}

/** After how much some work comes back, in words. */
@Injectable({ providedIn: 'root' })
export class Intervals {
  private readonly formats = inject(Formats);
  private readonly texts = inject(Texts);

  /** "la 10.000 km sau 12 luni", or nothing for work that does not come back by itself. */
  describe(interval: MaintenanceInterval | undefined): string | undefined {
    const { intervalKm, intervalMonths } = interval ?? {};
    const { t, count } = this.texts;
    const distance = intervalKm === undefined ? undefined : this.formats.kilometres(intervalKm);
    const time = intervalMonths === undefined ? undefined : count('count.months', intervalMonths);
    if (distance !== undefined && time !== undefined) {
      return t('interval.both', { distance, time });
    }
    const limit = distance ?? time;
    return limit === undefined ? undefined : t('interval.one', { limit });
  }
}
