import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProblemCode } from '../../core/api/problem';
import { OUTBOX, Waiting } from '../../core/device/outbox';
import { Explained, ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Notice } from '../notice/notice';
import { formatPlate } from '../plate/format-plate';
import { LinesQuestion } from './lines-question';

/** The person can put these right in the form. */
const MISTAKES: readonly ProblemCode[] = ['VALIDATION_FAILED', 'MILEAGE_CONFLICT'];
/** Sending these again would end in the same way. */
const FINAL: readonly ProblemCode[] = [
  'FORBIDDEN',
  'VEHICLE_NOT_FOUND',
  'SERVICE_RECORD_NOT_FOUND',
];

/** What becomes of something that waits on the phone, and what a person can do about it if it has stopped. */
@Component({
  selector: 'app-waiting-entry',
  imports: [LinesQuestion, Notice, RouterLink],
  templateUrl: './waiting-entry.html',
  styleUrl: './waiting-entry.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingEntry {
  readonly entry = input.required<Waiting>();

  protected readonly t = inject(Texts).t;
  private readonly outbox = inject(OUTBOX);
  private readonly session = inject(Session);
  private readonly problemTexts = inject(ProblemTexts);
  private readonly overlays = inject(Overlays);

  protected readonly state = computed(() => {
    const { kind, state, isHeldUp } = this.entry();
    if (state === 'sending') {
      return this.t('outbox.sending');
    }
    if (isHeldUp) {
      return this.t('outbox.photoHeldUp');
    }
    return this.t(
      kind === 'photo'
        ? 'outbox.photoWaits'
        : kind === 'new'
          ? 'outbox.newWaits'
          : 'outbox.changeWaits',
    );
  });
  private readonly explained = computed((): Explained => ({
    FORBIDDEN: this.t('outbox.forbidden'),
    MILEAGE_CONFLICT: this.t(this.session.isOwner() ? 'outbox.mileageOwner' : 'outbox.mileage'),
  }));
  protected readonly problem = computed(() => {
    const { problem } = this.entry();
    return problem && this.problemTexts.describe(problem, this.explained());
  });
  protected readonly correction = computed(() => {
    const { kind, recordId, problem } = this.entry();
    return kind !== 'photo' && problem !== undefined && MISTAKES.includes(problem.code)
      ? `/service-records/${recordId ?? ''}/edit`
      : undefined;
  });
  protected readonly repeatable = computed(() => {
    const { problem } = this.entry();
    return (
      problem !== undefined && this.correction() === undefined && !FINAL.includes(problem.code)
    );
  });
  protected readonly discardable = computed(() => {
    const { state, editable } = this.entry();
    return state === 'stopped' || (state === 'queued' && editable);
  });
  /** What became of copying, or of a decision. */
  protected readonly said = signal('');

  protected retry(): void {
    this.outbox?.retry(this.entry().id);
  }

  protected async chooseLines(whose: 'mine' | 'theirs'): Promise<void> {
    await this.outbox?.chooseLines(this.entry().id, whose);
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.entry().text);
      this.said.set(this.t('outbox.copied'));
    } catch {
      this.said.set(this.t('outbox.notCopied'));
    }
  }

  protected async discard(): Promise<void> {
    const { id, kind, text, vehicle } = this.entry();
    const plate = formatPlate(vehicle.licensePlate);
    const confirmed = await this.overlays.confirm({
      title: this.t(kind === 'change' ? 'outbox.discardChangeTitle' : 'outbox.discardTitle', {
        plate,
      }),
      text: this.t(kind === 'new' ? 'outbox.discardNewText' : 'outbox.discardText', { text }),
      confirm: this.t('outbox.discard'),
      destructive: true,
    });
    if (confirmed && (await this.outbox?.giveUp(id)) === false) {
      await this.overlays.notify(this.t('outbox.notDiscarded'));
    }
  }
}
