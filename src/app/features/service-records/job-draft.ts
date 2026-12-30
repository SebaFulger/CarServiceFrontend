import { DestroyRef, inject } from '@angular/core';
import { FormGroup } from '@angular/forms';
import { PAGE_MEMORY } from '../../core/device/page-memory';
import { KeptJob } from '../../shared/kept-job/kept-job';
import { LineEditor } from '../../shared/work-lines/line-editor';

interface Page {
  readonly address: string;
  readonly plate: string;
  /** Otherwise the server knows the job, and may know more about it by the time the person goes on. */
  readonly isNew: boolean;
}

/**
 * Writes down what is typed into the form of a job when the app goes to the background, because a phone may stop it
 * there. After that the form gets it back once. In a browser it does nothing.
 */
export class JobDraft {
  private readonly memory = inject(PAGE_MEMORY);
  private isKept = false;

  constructor(
    private readonly form: FormGroup,
    private readonly lines: LineEditor,
    private readonly page: () => Page,
  ) {
    const keep = () => {
      if (document.hidden && form.dirty) {
        this.keep();
      }
    };
    document.addEventListener('visibilitychange', keep);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', keep);
      this.drop();
    });
  }

  /** It was saved, or given up on purpose. */
  drop(): void {
    if (this.isKept) {
      this.isKept = false;
      this.memory?.write('job');
    }
  }

  /** Call it once the form is filled in. Returns whether there was anything. Whatever the person had not touched is as the server has it now. */
  goOn(): boolean {
    const job = this.memory?.left().job as KeptJob | undefined;
    if (job?.address !== this.page().address) {
      return false;
    }
    this.memory?.forget('job');
    this.isKept = true;
    this.form.patchValue(job.typed);
    for (const name of Object.keys(job.typed)) {
      this.form.get(name)?.markAsDirty();
    }
    if (job.lines !== undefined) {
      this.lines.putText(job.lines);
    }
    return true;
  }

  private keep(): void {
    const { address, plate, isNew } = this.page();
    const typed = Object.entries(this.form.controls).filter(
      ([, control]) => control !== this.lines.array && (isNew || control.dirty),
    );
    const job: KeptJob = {
      address,
      plate,
      typed: Object.fromEntries(typed.map(([name, { value }]) => [name, value as unknown])),
      lines: this.lines.array.dirty ? this.lines.text() : undefined,
    };
    this.isKept = true;
    this.memory?.write('job', job);
  }
}
