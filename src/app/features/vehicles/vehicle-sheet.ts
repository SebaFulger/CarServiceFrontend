import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { listLoader, loader } from '../../core/api/loader';
import { ServiceRecordItem, ServiceRecordQuery, Vehicle } from '../../core/api/models';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { PageTitle } from '../../core/layout/page-title';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Attachments } from '../../shared/attachments/attachments';
import { Place } from '../../shared/attachments/uploads';
import { HistoryEntry } from '../../shared/history-entry/history-entry';
import { ItemActions } from '../../shared/item-actions/item-actions';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { PhoneLink } from '../../shared/phone-link/phone-link';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { ShareLinks } from '../../shared/share-links/share-links';
import { FUEL_TEXTS } from '../../core/i18n/fuel-texts';

@Component({
  selector: 'app-vehicle-sheet',
  imports: [
    Attachments,
    HistoryEntry,
    IonIcon,
    ItemActions,
    Notice,
    Page,
    Pager,
    PhoneLink,
    Plate,
    ProblemMessage,
    ResultCount,
    RouterLink,
    ShareLinks,
  ],
  templateUrl: './vehicle-sheet.html',
  styleUrl: './vehicle-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VehicleSheet {
  readonly id = input.required<string>();
  /** The page of the history, bound to the address. */
  readonly page = input<string>();

  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly vehicle = loader(this.id, (id) => this.vehiclesApi.get(id));
  protected readonly history = listLoader(
    (): ServiceRecordQuery => ({
      vehicleId: this.id(),
      sort: 'SERVICE_DATE',
      direction: 'DESC',
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.recordsApi.list(query),
  );
  /** Newest first, with a heading for every year. Someone who looks for a job remembers about when it was. */
  protected readonly timeline = computed(() => {
    const parts: { readonly year: string; readonly records: ServiceRecordItem[] }[] = [];
    for (const record of this.history.data()?.items ?? []) {
      const year = record.serviceDate.slice(0, 4);
      const last = parts.at(-1);
      if (last?.year === year) {
        last.records.push(record);
      } else {
        parts.push({ year, records: [record] });
      }
    }
    return parts;
  });
  protected readonly plate = computed(() => formatPlate(this.vehicle.data()?.licensePlate ?? ''));
  protected readonly place = computed((): Place | undefined => {
    const vehicle = this.vehicle.data();
    return (
      vehicle && {
        vehicleId: vehicle.id,
        plate: this.plate(),
        address: `/vehicles/${vehicle.id}`,
      }
    );
  });
  protected readonly deletion = new Attempt();

  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/vehicles'),
    name: this.t('vehicles.title'),
  }));

  constructor() {
    addIcons({ addOutline });
    const title = inject(PageTitle);
    effect(() => {
      const vehicle = this.vehicle.data();
      if (vehicle !== undefined) {
        const car = `${vehicle.brand} ${vehicle.model}`;
        title.showSubject(this.t('vehicle.subject', { plate: this.plate(), car }));
      }
    });
  }

  /** What is known about the car, or nothing at all. */
  protected factsOf(vehicle: Vehicle): { text: TextKey; value: string }[] | undefined {
    const { mileageKm, year, fuel, engine, colour, vin } = vehicle;
    const facts: [TextKey, string | undefined][] = [
      ['vehicle.mileage', mileageKm === undefined ? undefined : this.formats.kilometres(mileageKm)],
      ['vehicles.year', year?.toString()],
      ['vehicle.fuel', fuel && this.t(FUEL_TEXTS[fuel])],
      ['vehicle.engine', engine],
      ['vehicle.colour', colour],
      ['vehicle.vin', vin],
    ];
    const known = facts.flatMap(([text, value]) => (value === undefined ? [] : [{ text, value }]));
    return known.length === 0 ? undefined : known;
  }

  /** Until when the papers are good. They still are on their last day. */
  protected papersOf(
    vehicle: Vehicle,
  ): { text: TextKey; until: string; expired: boolean }[] | undefined {
    const today = this.formats.today();
    const papers: [TextKey, string | undefined][] = [
      ['vehicle.inspection', vehicle.inspectionExpiresOn],
      ['vehicle.insurance', vehicle.insuranceExpiresOn],
      ['vehicle.roadTax', vehicle.roadTaxExpiresOn],
    ];
    const known = papers.flatMap(([text, until]) =>
      until === undefined ? [] : [{ text, until, expired: until < today }],
    );
    return known.length === 0 ? undefined : known;
  }

  protected async delete(vehicle: Vehicle): Promise<void> {
    const plate = this.plate();
    const confirmed = await this.overlays.confirm({
      title: this.t('vehicle.deleteTitle', { plate }),
      text: this.whatIsLost(),
      confirm: this.t('vehicle.delete'),
      destructive: true,
    });
    if (confirmed) {
      await this.deletion.run(async (stillOpen) => {
        await firstValueFrom(this.vehiclesApi.delete(vehicle.id));
        if (stillOpen()) {
          await this.visits.returnTo(this.back().address, { replaceUrl: true });
        }
        await this.overlays.notify(this.t('vehicle.deleted', { plate }));
      });
    }
  }

  private whatIsLost(): string {
    const work = this.history.data()?.totalItems;
    if (work === undefined) {
      return this.t('vehicle.deleteTextWithHistory');
    }
    return work === 0
      ? this.t('vehicle.deleteText')
      : this.t('vehicle.deleteTextWithWork', { work: this.texts.count('count.jobs', work) });
  }
}
