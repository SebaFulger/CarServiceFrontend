import { inject, signal } from '@angular/core';
import { FormControl } from '@angular/forms';
import { JobTemplate } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { LineEditor, LineForm, MAX_LINES } from '../../shared/work-lines/line-editor';
import { WorkTypes } from './work-types';

/** The part of the form that a usual job writes in, besides the lines. */
interface WorkForm {
  readonly controls: {
    readonly description: FormControl<string>;
    readonly warrantyNote: FormControl<string>;
  };
  markAsDirty(): void;
}

interface Wording {
  readonly description: string;
  readonly warrantyNote: string;
}

/** What a usual job has added to the form, so that it can be taken out again. */
interface Filled {
  readonly text: string;
  readonly lines: readonly LineForm[];
  readonly before: Wording;
  readonly after: Wording;
  /** The type that it has ticked. */
  readonly type?: string;
}

/** Puts a usual job into the form of some work, and takes it out again. */
export class UsualJob {
  private readonly texts = inject(Texts);

  readonly filled = signal<Filled | undefined>(undefined);
  /** The last one had more lines than there is room for, so nothing of it was added. */
  readonly tooMany = signal(false);

  constructor(
    private readonly form: WorkForm,
    private readonly lines: LineEditor,
    private readonly types: WorkTypes,
  ) {}

  /** Adds a usual job to what is there already. Nothing that someone has typed is replaced. */
  fillIn({ id, name, description, warrantyNote, lines }: JobTemplate): void {
    const room = this.lines.count() + lines.length <= MAX_LINES;
    this.tooMany.set(!room);
    this.filled.set(undefined);
    if (!room) {
      return;
    }
    const before = this.wording();
    const after = {
      description: [before.description.trim(), description ?? name].filter(Boolean).join('\n'),
      warrantyNote: before.warrantyNote.trim() || (warrantyNote ?? ''),
    };
    const added = this.lines.append(lines);
    const waiting = added.filter((line) => line.controls.unitPrice.value === '').length;
    this.change(after);
    const isTicked = this.types.isTicked(id);
    this.types.tick(id);
    const { t, count } = this.texts;
    this.filled.set({
      text: [
        t('workForm.filled', { name, lines: count('count.lines', lines.length) }),
        ...(waiting === 0
          ? []
          : [t('workForm.pricesMissing', { lines: count('count.lines', waiting) })]),
      ].join(' '),
      lines: added,
      before,
      after,
      type: isTicked ? undefined : id,
    });
  }

  /** What has been changed since stays as it is. */
  takeOut({ lines, before, after, type }: Filled): void {
    const { description, warrantyNote } = this.wording();
    this.lines.drop(lines);
    if (type !== undefined) {
      this.types.tick(type, false);
    }
    this.change({
      description: description === after.description ? before.description : description,
      warrantyNote: warrantyNote === after.warrantyNote ? before.warrantyNote : warrantyNote,
    });
    this.filled.set(undefined);
  }

  /** Other work is in the form now. */
  forget(): void {
    this.filled.set(undefined);
  }

  private wording(): Wording {
    const { description, warrantyNote } = this.form.controls;
    return { description: description.value, warrantyNote: warrantyNote.value };
  }

  private change({ description, warrantyNote }: Wording): void {
    this.form.controls.description.setValue(description);
    this.form.controls.warrantyNote.setValue(warrantyNote);
    this.form.markAsDirty();
  }
}
