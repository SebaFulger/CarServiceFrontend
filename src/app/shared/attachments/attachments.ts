import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  attachOutline,
  cameraOutline,
  closeOutline,
  documentTextOutline,
  imageOutline,
  trashOutline,
} from 'ionicons/icons';
import { filter, firstValueFrom, fromEvent, interval, map, merge } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { Available } from '../../core/api/available';
import { FilesApi } from '../../core/api/files-api';
import { loader } from '../../core/api/loader';
import { Attachment, AttachmentKind, AttachmentPage, AttachmentQuery } from '../../core/api/models';
import { isOutcomeUnknown } from '../../core/api/problem';
import { hasIdOfPhone, OUTBOX } from '../../core/device/outbox';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { ProblemMessage } from '../message/problem-message';
import { Notice } from '../notice/notice';
import { Segmented } from '../segmented/segmented';
import { WaitingTag } from '../waiting/waiting-tag';
import { FILE_KIND_TEXTS } from './file-kind-texts';
import { FileOpener } from './file-opener';
import { Picture } from './picture';
import { UnsentNote } from './unsent-note';
import { Place, Upload, Uploads } from './uploads';

interface Answer {
  readonly page: AttachmentPage;
  /** When it came, on the clock of this device. */
  readonly at: number;
}

const PAGE_SIZE = 24;
/** The addresses of an answer work for five minutes. They are asked for again a little earlier. */
const RENEW_AFTER_MS = 4 * 60_000;
const CHECK_EVERY_MS = 30_000;

/**
 * The photos and documents of a vehicle or a job, and the ones on their way there. The storage lets each
 * address go after five minutes, so an open page asks for new ones. A photo that is on the screen keeps its
 * old one, or a phone would download all of them again.
 */
@Component({
  selector: 'app-attachments',
  imports: [IonIcon, Notice, Picture, ProblemMessage, RouterLink, Segmented, WaitingTag],
  templateUrl: './attachments.html',
  styleUrl: './attachments.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Attachments {
  readonly place = input.required<Place>();

  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly wide = inject(Viewport).wide;
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  protected readonly count = this.texts.count;
  protected readonly uploads = inject(Uploads);
  protected readonly note = inject(UnsentNote);
  private readonly filesApi = inject(FilesApi);
  private readonly fileOpener = inject(FileOpener);
  private readonly overlays = inject(Overlays);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly kindTexts = FILE_KIND_TEXTS;
  protected readonly kinds = computed(() =>
    (['BEFORE', 'AFTER', 'OTHER'] as const).map((value) => ({
      value,
      text: this.t(FILE_KIND_TEXTS[value]),
    })),
  );
  protected readonly kind = signal<AttachmentKind>('OTHER');
  protected readonly deletion = new Attempt();
  protected readonly onPhone = hasIdOfPhone;

  private readonly vehicleId = computed(() => this.place().vehicleId);
  private readonly serviceRecordId = computed(() => this.place().serviceRecordId);
  private readonly pageIndex = linkedSignal({
    source: () => this.place().address,
    computation: () => 0,
  });
  private readonly query = computed((): AttachmentQuery => ({
    vehicleId: this.vehicleId(),
    serviceRecordId: this.serviceRecordId(),
    page: this.pageIndex(),
    size: PAGE_SIZE,
  }));
  protected readonly files = loader(
    this.query,
    (query) => this.fetch(query),
    ({ page }) => page.totalItems > 0,
  );
  /** The last answer, with what has been added and deleted here since. */
  private readonly answer = linkedSignal(() => this.files.data());
  protected readonly page = computed(() => this.answer()?.page);
  /** The address that each photo was first shown with, for as long as it works. */
  protected readonly sources = linkedSignal<
    AttachmentPage | undefined,
    Readonly<Partial<Record<string, string>>>
  >({
    source: this.page,
    computation: (page, last) =>
      Object.fromEntries(page?.items.map(({ id, url }) => [id, last?.value[id] ?? url]) ?? []),
  });
  protected readonly broken = signal<ReadonlySet<string>>(new Set());

  protected readonly waiting = computed(() => this.uploads.of(this.place()));
  private readonly available = inject(Available);
  /** A phone keeps what is added until it can be sent, so there nothing changes. */
  private readonly phoneKeeps = inject(OUTBOX) !== null;
  /** Without a storage nothing can be added either, and the list has already said so. */
  private readonly mayAdd = computed(
    () => this.session.canEdit() && this.files.problem()?.code !== 'UPLOADS_UNAVAILABLE',
  );
  protected readonly canAdd = computed(
    () => this.mayAdd() && (this.phoneKeeps || this.available.uploads()),
  );
  protected readonly switchedOff = computed(() => this.mayAdd() && !this.canAdd());
  protected readonly lost = computed(
    () => this.note.lostPages().filter((page) => page === this.place().address).length,
  );
  /** The general text asks people to try again, and these files do that by themselves. */
  private readonly explained = computed(() => ({ RATE_LIMITED: this.t('files.busy') }));
  /** Said once for all of them. The rest of the page goes on working. */
  protected readonly obstacle = computed(() => {
    const problem = this.waiting().length > 0 ? this.uploads.obstacle() : undefined;
    return problem && isOutcomeUnknown(problem)
      ? this.t('files.noSignal')
      : problem && this.problemTexts.describe(problem, this.explained());
  });
  protected readonly progress = computed(() => {
    const tally = this.uploads.tallyOf(this.place());
    if (tally === undefined || tally.chosen === 0) {
      return '';
    }
    const files = this.count('count.files', tally.saved);
    return tally.saved === tally.chosen
      ? this.t('files.allSaved', { files })
      : this.t('files.savedSoFar', { saved: tally.saved, chosen: tally.chosen });
  });

  constructor() {
    addIcons({
      attachOutline,
      cameraOutline,
      closeOutline,
      documentTextOutline,
      imageOutline,
      trashOutline,
    });
    if (!this.phoneKeeps && this.session.canEdit()) {
      this.available.ask();
    }
    this.uploads.saved.pipe(takeUntilDestroyed()).subscribe((file) => {
      this.show(file);
    });
    merge(interval(CHECK_EVERY_MS), fromEvent(document, 'visibilitychange'))
      .pipe(
        filter(() => !document.hidden && !this.fresh()),
        takeUntilDestroyed(),
      )
      .subscribe(() => void this.renew());
    this.destroyRef.onDestroy(() => {
      this.uploads.leave(this.place());
    });
  }

  protected takePhoto(camera: HTMLInputElement): void {
    this.note.expectPhoto(this.place().address);
    camera.click();
  }

  protected choose(input: HTMLInputElement): void {
    const files = [...(input.files ?? [])];
    // The same file can then be chosen once more, for example after it was deleted.
    input.value = '';
    if (files.length > 0) {
      this.uploads.add(this.place(), this.kind(), files);
    }
    // Only now, when they are noted as not saved.
    this.note.expectPhoto();
  }

  protected turnTo(step: -1 | 1): void {
    const last = (this.page()?.totalPages ?? 1) - 1;
    this.pageIndex.update((index) => Math.min(Math.max(index + step, 0), last));
    this.heading().nativeElement.focus();
  }

  protected isPhoto({ contentType }: Attachment): boolean {
    return contentType.startsWith('image/');
  }

  protected mayDelete({ uploadedBy }: Attachment): boolean {
    const own = this.session.canEdit() && uploadedBy.id === this.session.user()?.id;
    return own || this.session.isOwner();
  }

  /** What a screen reader says for a photo. Its name in the phone would say nothing. */
  protected describe(file: Attachment, index: number): string {
    const { kind, createdAt, uploadedBy, fileName } = file;
    return this.isPhoto(file)
      ? this.t('files.photo', {
          number: index + 1,
          kind: this.t(FILE_KIND_TEXTS[kind]),
          day: this.formats.dayOf(createdAt),
          who: uploadedBy.fullName,
        })
      : fileName;
  }

  protected stateOf({ step, progress, refused, problem }: Upload): string {
    switch (step) {
      case 'preparing':
        return this.t('files.preparing');
      case 'waiting':
        return this.t('files.waiting');
      case 'sending':
        return this.t('files.sending', { progress });
      case 'checking':
        return this.t('files.checking');
      case 'failed':
        if (refused !== undefined || problem === undefined) {
          return this.t(refused ?? 'files.unreadable');
        }
        return isOutcomeUnknown(problem)
          ? this.t('files.notArrived')
          : this.problemTexts.describe(problem);
    }
  }

  /** The addresses are nearly always fresh. They are not when a phone has just woken up. */
  protected async open(event: MouseEvent, { id }: Attachment): Promise<void> {
    if (this.fresh()) {
      return;
    }
    event.preventDefault();
    const opened = await this.fileOpener.open(async () => {
      await this.renew();
      return this.fresh() ? this.page()?.items.find((file) => file.id === id)?.url : undefined;
    });
    if (!opened) {
      await this.overlays.notify(this.t('files.notOpened'));
    }
  }

  protected async photoFailed({ id, url }: Attachment): Promise<void> {
    let latest: string | undefined = url;
    if (this.sources()[id] === url) {
      latest = undefined;
      if (!this.fresh()) {
        await this.renew();
        latest = this.fresh() ? this.page()?.items.find((file) => file.id === id)?.url : undefined;
      }
    }
    if (latest === undefined) {
      this.broken.update((broken) => new Set([...broken, id]));
    } else {
      this.sources.update((sources) => ({ ...sources, [id]: latest }));
    }
  }

  protected async giveUp(upload: Upload): Promise<void> {
    const { number, fileName: name } = upload;
    const lose =
      upload.refused !== undefined ||
      (await this.overlays.confirm({
        title: this.t('files.giveUpTitle', { number, name }),
        text: this.t('files.giveUpText'),
        confirm: this.t('files.giveUp'),
        cancel: this.t('files.keep'),
        destructive: true,
      }));
    if (lose) {
      this.uploads.giveUp(upload.id);
      this.heading().nativeElement.focus();
    }
  }

  protected async delete(file: Attachment, name: string): Promise<void> {
    const confirmed = await this.overlays.confirm({
      title: this.t(this.isPhoto(file) ? 'files.deletePhotoTitle' : 'files.deleteTitle', { name }),
      text: this.t('files.deleteText'),
      confirm: this.t('files.delete'),
      destructive: true,
    });
    if (confirmed) {
      await this.deletion.run(async (stillOpen) => {
        await firstValueFrom(this.filesApi.delete(file.id));
        if (stillOpen()) {
          this.hide(file);
          this.heading().nativeElement.focus();
        }
        await this.overlays.notify(this.t('files.deleted'));
      });
    }
  }

  private fetch(query: AttachmentQuery) {
    return this.filesApi.list(query).pipe(map((page): Answer => ({ page, at: Date.now() })));
  }

  private fresh(): boolean {
    const answer = this.answer();
    return answer !== undefined && Date.now() - answer.at < RENEW_AFTER_MS;
  }

  /** Quietly: without a signal the page stays as it is, and the next check tries again. */
  private async renew(): Promise<void> {
    const before = this.answer();
    if (before === undefined) {
      return;
    }
    const answer = await firstValueFrom(
      this.fetch(this.query()).pipe(takeUntilDestroyed(this.destroyRef)),
      { defaultValue: undefined },
    ).catch(() => undefined);
    if (answer === undefined) {
      return;
    }
    if (this.answer() !== before) {
      // Something was added, deleted or asked for meanwhile, which this answer may not know about.
      await this.renew();
      return;
    }
    this.answer.set(answer);
    if (this.broken().size > 0) {
      const urls = answer.page.items.filter(({ id }) => this.broken().has(id));
      this.sources.update((sources) => ({
        ...sources,
        ...Object.fromEntries(urls.map(({ id, url }) => [id, url])),
      }));
      this.broken.set(new Set());
    }
  }

  private show(file: Attachment): void {
    const { vehicleId, serviceRecordId } = this.place();
    const belongs =
      file.vehicleId === vehicleId &&
      (serviceRecordId === undefined || file.serviceRecordId === serviceRecordId);
    if (!belongs) {
      return;
    }
    if (this.pageIndex() > 0) {
      this.pageIndex.set(0);
    } else if (this.answer() === undefined) {
      this.files.reload();
    } else if (!this.page()?.items.some(({ id }) => id === file.id)) {
      // A file whose answer was lost may be in the list by now.
      this.replaceItems((items) => [file, ...items], 1);
    }
  }

  private hide(file: Attachment): void {
    this.replaceItems((items) => items.filter(({ id }) => id !== file.id), -1);
    void this.renew();
  }

  private replaceItems(change: (items: Attachment[]) => Attachment[], difference: number): void {
    this.answer.update(
      (answer) =>
        answer && {
          at: answer.at,
          page: {
            ...answer.page,
            items: change(answer.page.items),
            totalItems: answer.page.totalItems + difference,
          },
        },
    );
  }
}
