import { computed, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { ServiceRecord, VehicleSummary } from '../../core/api/models';
import { sameLines, Work, workOf } from '../../core/api/work';
import { OUTBOX } from '../../core/device/outbox';
import { PAGE_MEMORY } from '../../core/device/page-memory';
import { addressOf, KeptJob } from '../../shared/kept-job/kept-job';
import { LineEditor } from '../../shared/work-lines/line-editor';

interface Page {
  readonly address: string;
  readonly car: VehicleSummary | null;
  /** What the form was filled in from. Left out for a new job. */
  readonly record?: ServiceRecord;
}

/**
 * Writes down what is typed into the form of a job when the app goes to the background, because a phone may stop it
 * there. After that the form gets it back once. In a browser it does nothing.
 */
export class JobDraft {
  private readonly memory = inject(PAGE_MEMORY);
  private readonly outbox = inject(OUTBOX);
  private isKept = false;
  /** The queue has it, and sends it after a start as well. Offered again, it would become a second job. */
  private isSaving = false;
  /** The app went to the background meanwhile. */
  private hasLeft = false;
  /** What was left for this page, until the form takes it over. */
  readonly left = computed(() => {
    const job = this.memory?.left().job as KeptJob | undefined;
    return job !== undefined && addressOf(job, this.outbox) === this.page().address
      ? job
      : undefined;
  });

  constructor(
    private readonly form: FormGroup,
    private readonly lines: LineEditor,
    private readonly page: () => Page,
  ) {
    this.memory?.leaving.pipe(takeUntilDestroyed()).subscribe(() => {
      if (form.dirty) {
        this.keep();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.drop();
    });
  }

  /** It is up to the form now, so nobody else is told of it. */
  take(): KeptJob | undefined {
    const job = this.left();
    if (job !== undefined) {
      this.memory?.forget('job');
      this.isKept = true;
    }
    return job;
  }

  /** Call it once the form is filled in from what `goingOn` gives. */
  putBack({ typed, lines }: KeptJob): void {
    this.form.patchValue(typed);
    for (const name of Object.keys(typed)) {
      this.form.get(name)?.markAsDirty();
    }
    if (lines !== undefined) {
      this.lines.putText(lines);
    }
  }

  async whileSaving<Answer>(save: () => Promise<Answer>): Promise<Answer> {
    const wasKept = this.isKept;
    this.isSaving = true;
    const saving = save().finally(() => {
      this.isSaving = false;
    });
    void this.outbox?.settled().then(() => {
      // Now the queue has it, and nothing is ever missing from both.
      if (this.isSaving) {
        this.drop();
      }
    });
    try {
      const answer = await saving;
      this.drop();
      return answer;
    } catch (error) {
      if (wasKept || this.hasLeft) {
        this.keep();
      }
      throw error;
    } finally {
      this.hasLeft = false;
    }
  }

  private drop(): void {
    if (this.isKept) {
      this.isKept = false;
      this.memory?.write('job');
    }
  }

  private keep(): void {
    if (this.isSaving) {
      // Only if it comes back.
      this.hasLeft = true;
      return;
    }
    this.isKept = true;
    const { address, car, record } = this.page();
    const typed = Object.entries(this.form.controls).filter(
      ([, control]) => control !== this.lines.array && (record === undefined || control.dirty),
    );
    const job: KeptJob = {
      address,
      plate: car?.licensePlate ?? '',
      // Nobody has to know the customer to go on.
      record: record && { ...record, customer: undefined },
      seen: record && this.outbox?.seenOf(record),
      appointmentId: record && this.outbox?.appointmentOf(record.id),
      typed: {
        ...Object.fromEntries(typed.map(([name, { value }]) => [name, value as unknown])),
        ...(record === undefined && { vehicle: car && summaryOf(car) }),
      },
      lines: this.lines.array.dirty ? this.lines.text() : undefined,
    };
    this.memory?.write('job', job);
  }
}

/** A page has more of a car than its form needs, with its notes and its owner. */
function summaryOf({ id, licensePlate, brand, model }: VehicleSummary): VehicleSummary {
  return { id, licensePlate, brand, model };
}

/**
 * The job from which a form goes on after a stop. It is the job as it is now, but whatever the person has typed over is as
 * they saw it. So the form shows what will be saved, and the queue finds out if a colleague has written there since.
 *
 * What they had sent themselves is no news, and neither is what stood there before that. Which of the two is there now
 * depends on whether somebody has given up meanwhile what waited.
 */
export function goingOn(
  now: ServiceRecord,
  { record, seen = [], typed, lines }: KeptJob,
): ServiceRecord {
  if (record === undefined) {
    return now;
  }
  const current = workOf(now);
  const known = [workOf(record), ...seen];
  const isNews = (field: keyof Work) =>
    field === 'lines'
      ? lines !== undefined && !known.some((work) => sameLines(work.lines, current.lines))
      : field in typed && !known.some((work) => work[field] === current[field]);
  const news = FIELDS.filter(isNews);
  const { mechanic } = isNews('mechanicId') ? record : now;
  if (news.length === 0 && mechanic === now.mechanic) {
    // The same one, because the queue knows it.
    return now;
  }
  const seenThen = Object.fromEntries(news.map((field) => [field, record[field]]));
  return { ...now, ...(seenThen as Partial<ServiceRecord>), mechanic };
}

const FIELDS = [
  'serviceDate',
  'mileageKm',
  'description',
  'status',
  'warrantyNote',
  'lines',
] as const;
