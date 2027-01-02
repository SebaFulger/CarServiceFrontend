import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { callOutline } from 'ionicons/icons';

/** A shorter one is only a part, as before the slash in "0264/555018". */
const SHORTEST_NUMBER = 9;
/** The zero in "+40 (0)744 118 203" is for calls within the country. */
const ZERO_AFTER_COUNTRY_CODE = /^([\s(]*(?:\+|00)[\d\s().-]*?)\(0\)/;

/** Calls a customer. Shows the number as someone wrote it down. */
@Component({
  selector: 'app-phone-link',
  imports: [IonIcon],
  template: `
    <a class="link" [href]="link()">
      <ion-icon name="call-outline" aria-hidden="true" />{{ phone() }}
    </a>
  `,
  styleUrl: './phone-link.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhoneLink {
  readonly phone = input.required<string>();

  /** Calls the first number where two are noted, as in "0744 118 203 / 0264 555 018". */
  protected readonly link = computed(() => {
    let number = '';
    for (const part of this.phone().replace(ZERO_AFTER_COUNTRY_CODE, '$1').split('/')) {
      if (number.replace('+', '').length < SHORTEST_NUMBER) {
        number += part.replace(/[^+\d]/g, '');
      }
    }
    return `tel:${number}`;
  });

  constructor() {
    addIcons({ callOutline });
  }
}
