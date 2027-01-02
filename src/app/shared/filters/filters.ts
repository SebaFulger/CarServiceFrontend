import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { optionsOutline } from 'ionicons/icons';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { Period } from './period';
import { PeriodFields } from './period-fields';

let instances = 0;

/**
 * Narrows down a list to a period, and to whatever its content offers. On a phone all of it waits behind
 * a button, with room beside it for the order of the list.
 */
@Component({
  selector: 'app-filters',
  imports: [IonIcon, PeriodFields],
  templateUrl: './filters.html',
  styleUrl: './filters.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Filters {
  readonly period = input.required<Period>();
  /** How many filters are in use. The two ends of a period count as one. */
  readonly count = input.required<number>();
  readonly periodChosen = output<Period>();

  protected readonly id = `filters-${instances++}`;
  protected readonly wide = inject(Viewport).wide;
  protected readonly t = inject(Texts).t;
  protected readonly open = signal(false);

  constructor() {
    addIcons({ optionsOutline });
  }
}
