import { inject } from '@angular/core';
import { Formats } from '../i18n/formats';
import { everyMinute } from './every-minute';

/** Works when a day begins in the shop, for a page that lies open through the night. Call it where `inject` works. */
export function onNewDay(work: () => void): void {
  const formats = inject(Formats);
  let day = formats.today();
  everyMinute(() => {
    const today = formats.today();
    if (today !== day) {
      day = today;
      work();
    }
  });
}
