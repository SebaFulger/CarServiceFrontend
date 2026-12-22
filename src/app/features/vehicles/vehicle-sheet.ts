import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  callOutline,
  createOutline,
  ellipsisVerticalOutline,
  trashOutline,
} from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { ServiceRecordQuery, Vehicle } from '../../core/api/models';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { pageIndex } from '../../core/layout/list-address';
import { PageTitle } from '../../core/layout/page-title';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { MenuItem, Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { HistoryEntry } from '../../shared/history-entry/history-entry';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';

const PAGE_SIZE = 20;

@Component({
  selector: 'app-vehicle-sheet',
  imports: [
    HistoryEntry,
    IonIcon,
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
  protected readonly wide = inject(Viewport).wide;
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly overlays = inject(Overlays);
  private readonly router = inject(Router);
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
  protected readonly deletion = new Attempt();

  protected readonly back = computed(() => ({
    address: this.visits.lastAddressOf('/vehicles'),
    name: this.t('vehicles.title'),
  }));

  constructor() {
    addIcons({ addOutline, callOutline, createOutline, ellipsisVerticalOutline, trashOutline });
    const title = inject(PageTitle);
    effect(() => {
      const vehicle = this.vehicle.data();
      if (vehicle !== undefined) {
        const { licensePlate, brand, model } = vehicle;
        title.showSubject(
          this.t('vehicle.subject', {
            plate: formatPlate(licensePlate),
            car: `${brand} ${model}`,
          }),
        );
      }
    });
  }

  protected phoneLink(phone: string): string {
    return `tel:${phone.replace(/[^+\d]/g, '')}`;
  }

  protected async openMenu(vehicle: Vehicle): Promise<void> {
    const items: MenuItem<'edit' | 'delete'>[] = [
      { id: 'edit', text: this.t('vehicle.edit'), icon: 'create-outline' },
    ];
    if (this.session.isOwner()) {
      items.push({
        id: 'delete',
        text: this.t('vehicle.delete'),
        icon: 'trash-outline',
        destructive: true,
      });
    }
    const choice = await this.overlays.choose(formatPlate(vehicle.licensePlate), items);
    if (choice === 'edit') {
      await this.router.navigate(['/vehicles', vehicle.id, 'edit']);
    } else if (choice === 'delete') {
      await this.delete(vehicle);
    }
  }

  protected async delete(vehicle: Vehicle): Promise<void> {
    const plate = formatPlate(vehicle.licensePlate);
    const work = this.history.data()?.totalItems ?? 0;
    const confirmed = await this.overlays.confirm({
      title: this.t('vehicle.deleteTitle', { plate }),
      text:
        work === 0
          ? this.t('vehicle.deleteText')
          : this.t('vehicle.deleteTextWithWork', { work: this.texts.count('count.jobs', work) }),
      confirm: this.t('vehicle.delete'),
      destructive: true,
    });
    if (confirmed) {
      await this.deletion.run(async () => {
        await firstValueFrom(this.vehiclesApi.delete(vehicle.id));
        await this.visits.returnTo(this.back().address, { replaceUrl: true });
        await this.overlays.notify(this.t('vehicle.deleted', { plate }));
      });
    }
  }
}
