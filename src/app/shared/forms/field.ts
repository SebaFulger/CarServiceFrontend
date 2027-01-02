import {
  AfterContentInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormGroupDirective, NgControl, ValidationErrors } from '@angular/forms';
import { merge } from 'rxjs';
import { FieldErrorCode } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { FormFields } from './form-fields';

export type FieldMessages = Partial<Record<FieldErrorCode, TextKey>>;

const MESSAGES: Record<FieldErrorCode, TextKey> = {
  REQUIRED: 'field.required',
  TOO_SHORT: 'field.tooShort',
  TOO_LONG: 'field.tooLong',
  INVALID_FORMAT: 'field.invalidFormat',
  INVALID_VALUE: 'field.invalidValue',
  OUT_OF_RANGE: 'field.outOfRange',
  TOO_MANY_DECIMALS: 'field.tooManyDecimals',
  IN_FUTURE: 'field.inFuture',
  OUT_OF_ORDER: 'problem.mileageConflict',
  TAKEN: 'field.taken',
  BREACHED_PASSWORD: 'field.breachedPassword',
  INCORRECT_PASSWORD: 'field.incorrectPassword',
};

let instances = 0;

/** A label, a control of the form, and below it what is wrong or a hint. */
@Component({
  selector: 'app-field',
  templateUrl: './field.html',
  styleUrl: './field.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Field implements AfterContentInit {
  readonly label = input.required<string>();
  readonly hint = input<string>();
  readonly optional = input(false);
  /** For a field in a column that has its name at the top. */
  readonly labelHidden = input(false);
  /** Texts for this field where the general one would not say what to do. */
  readonly messages = input<FieldMessages>({});
  /** What stands for the placeholders in them, such as the name of a colleague. */
  readonly messageParams = input<Record<string, string>>({});

  /** For several radio buttons inside an `appControlGroup`, which no label can point at. */
  readonly group = input(false);

  readonly id = `field-${instances++}`;
  readonly labelId = `${this.id}-label`;
  protected readonly errorId = `${this.id}-error`;
  protected readonly hintId = `${this.id}-hint`;

  protected readonly t = inject(Texts).t;
  private readonly count = inject(Texts).count;
  private readonly form = inject(FormGroupDirective);
  private readonly control = contentChild.required(NgControl);
  private readonly destroyRef = inject(DestroyRef);
  /** Only the mistakes that are worth showing by now. */
  private readonly errors = signal<ValidationErrors | null>(null);

  readonly error = computed(() => {
    const found = Object.entries(this.errors() ?? {}).at(0);
    if (found === undefined) {
      return undefined;
    }
    const [code, detail] = found as [FieldErrorCode, true | { limit: number }];
    const own = this.messages()[code];
    if (own === undefined && code === 'TOO_LONG' && detail !== true) {
      return this.t('field.tooLongFor', { limit: this.count('count.characters', detail.limit) });
    }
    // The API may be newer than this app and send a code without a text.
    return this.t(
      own ?? (MESSAGES as FieldMessages)[code] ?? 'field.invalidFormat',
      this.messageParams(),
    );
  });

  /** What a screen reader says after the label. */
  readonly describedBy = computed(() => {
    const notes = [this.error() && this.errorId, this.hint() && this.hintId].filter(Boolean);
    return notes.join(' ') || null;
  });

  constructor() {
    const fields = inject(FormFields);
    fields.add(this);
    this.destroyRef.onDestroy(() => {
      fields.remove(this);
    });
  }

  isFor(control: AbstractControl): boolean {
    return this.control().control === control;
  }

  ngAfterContentInit(): void {
    const { control } = this.control();
    if (control !== null) {
      const show = () => {
        // Nobody is told off for a field they are still filling in or have not reached yet.
        const finished = (control.touched && control.dirty) || this.form.submitted;
        this.errors.set(finished ? control.errors : null);
      };
      // A field can appear because it was found missing.
      show();
      merge(control.events, this.form.ngSubmit)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(show);
    }
  }
}
