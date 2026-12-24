import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, callOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { ServiceRecordQuery, Vehicle } from '../../core/api/models';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { PageTitle } from '../../core/layout/page-title';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { HistoryEntry } from '../../shared/history-entry/history-entry';
import { ItemActions } from '../../shared/item-actions/item-actions';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';

/** A shorter one is only a part, as before the slash in "0264/555018". */
const SHORTEST_NUMBER = 9;
/** The zero in "+40 (0)744 118 203" is for calls within the country. */
const ZERO_AFTER_COUNTRY_CODE = /^([\s(]*(?:\+|00)[\d\s().-]*?)\(0\)/;

@Component({
  selector: 'app-vehicle-sheet',
  imports: [
    HistoryEntry,
    IonIcon,
    ItemActions,
    Notice,
    Page,
    Pager,
    Plate,
    ProblemMessage,
    ResultCount,
    RouterLink,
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
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly vehicle = loader(this.id, (id) => this.vehiclesApi.get(id));
  protected readonly history = loader(
    (): ServiceRecordQuery => ({
      vehicleId: this.id(),
      sort: 'SERVICE_DATE',
      direction: 'DESC',
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.recordsApi.list(query),
    { keepPrevious: true },
  );
  protected readonly plate = computed(() => formatPlate(this.vehicle.data()?.licensePlate ?? ''));
  protected readonly deletion = new Attempt();

  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/vehicles'),
    name: this.t('vehicles.title'),
  }));

  constructor() {
    addIcons({ addOutline, callOutline });
    const title = inject(PageTitle);
    effect(() => {
      const vehicle = this.vehicle.data();
      if (vehicle !== undefined) {
        const car = `${vehicle.brand} ${vehicle.model}`;
        title.showSubject(this.t('vehicle.subject', { plate: this.plate(), car }));
      }
    });
  }

  /** Calls the first number where two are noted, as in "0744 118 203 / 0264 555 018". */
  protected phoneLink(phone: string): string {
    let number = '';
    for (const part of phone.replace(ZERO_AFTER_COUNTRY_CODE, '$1').split('/')) {
      if (number.replace('+', '').length < SHORTEST_NUMBER) {
        number += part.replace(/[^+\d]/g, '');
      }
    }
    return `tel:${number}`;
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
