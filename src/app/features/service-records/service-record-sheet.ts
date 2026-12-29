import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { loader } from '../../core/api/loader';
import { ServiceRecord } from '../../core/api/models';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { KIND_TEXTS } from '../../core/i18n/work-texts';
import { PageTitle } from '../../core/layout/page-title';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Attachments } from '../../shared/attachments/attachments';
import { Place } from '../../shared/attachments/uploads';
import { ItemActions } from '../../shared/item-actions/item-actions';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { ShareLinks } from '../../shared/share-links/share-links';
import { WorkStatus } from '../../shared/work-status/work-status';

/** One work order in full: a list shows only the beginning of a long note. */
@Component({
  selector: 'app-service-record-sheet',
  imports: [
    Attachments,
    ItemActions,
    Notice,
    Page,
    Plate,
    ProblemMessage,
    RouterLink,
    ShareLinks,
    WorkStatus,
  ],
  templateUrl: './service-record-sheet.html',
  styleUrl: './service-record-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceRecordSheet {
  readonly id = input.required<string>();

  protected readonly formats = inject(Formats);
  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly t = inject(Texts).t;
  protected readonly wide = inject(Viewport).wide;
  protected readonly kindTexts = KIND_TEXTS;
  private readonly session = inject(Session);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly overlays = inject(Overlays);
  private readonly visits = inject(Visits);

  protected readonly record = loader(this.id, (id) => this.recordsApi.get(id));
  protected readonly place = computed((): Place | undefined => {
    const record = this.record.data();
    return (
      record && {
        vehicleId: record.vehicle.id,
        serviceRecordId: record.id,
        plate: formatPlate(record.vehicle.licensePlate),
        address: `/service-records/${record.id}`,
      }
    );
  });
  protected readonly deletion = new Attempt();
  /** Once work is invoiced, a mechanic can only look at it. Nobody expects to change it who never could. */
  protected readonly locked = computed(
    () =>
      this.record.data()?.status === 'INVOICED' &&
      this.session.canEdit() &&
      !this.session.isOwner(),
  );
  protected readonly editable = computed(() => (this.locked() ? undefined : this.record.data()));

  /** Back to the car, for someone who came from there. */
  protected readonly back = computed(() => {
    const record = this.record.data();
    const vehicleSheet = record && `/vehicles/${record.vehicle.id}`;
    return vehicleSheet !== undefined && this.visits.isBehind(vehicleSheet)
      ? { address: vehicleSheet, name: this.t('vehicle.title') }
      : { address: this.visits.lastAddressOf('/service-records'), name: this.t('work.title') };
  });

  constructor() {
    const title = inject(PageTitle);
    effect(() => {
      const record = this.record.data();
      if (record !== undefined) {
        title.showSubject(this.t('workSheet.subject', nameOf(record, this.formats)));
      }
    });
  }

  protected async delete(record: ServiceRecord): Promise<void> {
    const name = nameOf(record, this.formats);
    const confirmed = await this.overlays.confirm({
      title: this.t('workSheet.deleteTitle', name),
      text: this.t('workSheet.deleteText', name),
      confirm: this.t('workSheet.delete'),
      destructive: true,
    });
    if (confirmed) {
      await this.deletion.run(async (stillOpen) => {
        await firstValueFrom(this.recordsApi.delete(record.id));
        if (stillOpen()) {
          await this.visits.returnTo(this.back().address, { replaceUrl: true });
        }
        await this.overlays.notify(this.t('workSheet.deleted', name));
      });
    }
  }
}

/** A work order has no name of its own. People tell them apart by car and day. */
function nameOf({ vehicle, serviceDate }: ServiceRecord, formats: Formats) {
  return { plate: formatPlate(vehicle.licensePlate), date: formats.day(serviceDate) };
}
