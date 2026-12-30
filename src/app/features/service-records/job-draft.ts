import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { ServiceRecord } from '../../core/api/models';
import { OUTBOX } from '../../core/device/outbox';
import { PAGE_MEMORY } from '../../core/device/page-memory';
import { KeptJob } from '../../shared/kept-job/kept-job';
import { LineEditor } from '../../shared/work-lines/line-editor';

interface Page {
  readonly address: string;
  readonly plate: string;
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

  /** What was left for this page. It is the turn of the form then, so nobody else is told of it. */
  take(): KeptJob | undefined {
    const job = this.memory?.left().job as KeptJob | undefined;
    if (job?.address !== this.page().address) {
      return undefined;
    }
    this.memory?.forget('job');
    this.isKept = true;
    if (job.record !== undefined && job.sent !== undefined) {
      this.outbox?.kept.set(job.record, job.sent);
    }
    return job;
  }

  /** Call it once the form is filled in from the job as the person saw it. */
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
      if (wasKept || this.isKept) {
        this.keep();
      }
      throw error;
    }
  }

  private drop(): void {
    if (this.isKept) {
      this.isKept = false;
      this.memory?.write('job');
    }
  }

  private keep(): void {
    this.isKept = true;
    if (this.isSaving) {
      // Only if it comes back.
      return;
    }
    const { address, plate, record } = this.page();
    const typed = Object.entries(this.form.controls).filter(
      ([, control]) => control !== this.lines.array && (record === undefined || control.dirty),
    );
    const job: KeptJob = {
      address,
      plate,
      // Nobody has to know the customer to go on.
      record: record && { ...record, customer: undefined },
      sent: record && this.outbox?.kept.get(record),
      typed: Object.fromEntries(typed.map(([name, { value }]) => [name, value as unknown])),
      lines: this.lines.array.dirty ? this.lines.text() : undefined,
    };
    this.memory?.write('job', job);
  }
}
