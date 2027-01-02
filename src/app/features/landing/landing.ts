import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Available } from '../../core/api/available';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { HistoryEntry, HistoryItem } from '../../shared/history-entry/history-entry';
import { Plate } from '../../shared/plate/plate';
import { PublicPage } from '../../shared/public-page/public-page';

interface ExampleEntry extends Omit<HistoryItem, 'description'> {
  readonly work: TextKey;
}

/** An imagined car. The page says that it is one. */
const CAR = { licensePlate: 'B123KLM', name: 'Volkswagen Golf', year: 2014, mileageKm: 187420 };
const HISTORY: readonly ExampleEntry[] = [
  {
    serviceDate: '2026-12-09',
    mileageKm: 187420,
    work: 'landing.workOil',
    mechanic: { fullName: 'Vlad Stănescu' },
    total: 540,
  },
  {
    serviceDate: '2026-05-21',
    mileageKm: 176055,
    work: 'landing.workBrakes',
    mechanic: { fullName: 'Mihai Rusu' },
    total: 875.5,
  },
  {
    serviceDate: '2025-11-03',
    mileageKm: 164310,
    work: 'landing.workTiming',
    mechanic: { fullName: 'Vlad Stănescu' },
    total: 1980,
  },
];

const BENEFITS = [
  { title: 'landing.phoneTitle', text: 'landing.phoneText' },
  { title: 'landing.dataTitle', text: 'landing.dataText' },
  { title: 'landing.teamTitle', text: 'landing.teamText' },
] as const satisfies readonly { readonly title: TextKey; readonly text: TextKey }[];

/** What someone sees who does not have an account yet. */
@Component({
  selector: 'app-landing',
  imports: [HistoryEntry, PageHeading, Plate, PublicPage, RouterLink],
  templateUrl: './landing.html',
  styleUrl: './landing.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Landing {
  protected readonly t = inject(Texts).t;
  protected readonly formats = inject(Formats);
  protected readonly available = inject(Available);

  protected readonly car = CAR;
  protected readonly history = computed(() =>
    HISTORY.map(({ work, ...entry }) => ({ ...entry, description: this.t(work) })),
  );
  protected readonly benefits = BENEFITS;

  constructor() {
    this.available.ask();
  }
}
