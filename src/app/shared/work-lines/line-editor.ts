import { computed, inject, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, NonNullableFormBuilder } from '@angular/forms';
import { JobTemplateLine, WorkLineKind } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Session } from '../../core/session/session';
import { amountRule, quantityRule, readQuantity, valueOf } from '../forms/numbers';
import { maxLength, required, toLine } from '../forms/validators';

export type LineForm = FormGroup<{
  kind: FormControl<WorkLineKind>;
  description: FormControl<string>;
  quantity: FormControl<string>;
  unitPrice: FormControl<string>;
}>;

/** One line as it stands in its fields. */
export type LineText = ReturnType<LineForm['getRawValue']>;

/** The API takes no more. */
export const MAX_LINES = 50;

/**
 * Labour and parts as a part of a larger form. Create it where `inject` works, and add its `array` to the
 * form. A line that was removed is only disabled, so that it is not sent and can still be put back.
 */
export class LineEditor {
  private readonly formats = inject(Formats);
  private readonly session = inject(Session);
  private readonly builder = inject(NonNullableFormBuilder);

  readonly array = new FormArray<LineForm>([]);
  private readonly shown = signal<readonly LineForm[]>([]);
  /** Every line in its place, also the removed ones. */
  readonly rows = this.shown.asReadonly();
  readonly count = computed(() => this.rows().filter(({ enabled }) => enabled).length);
  readonly full = computed(() => this.count() >= MAX_LINES);

  /** @param options In a template a price may wait until the work is done. */
  constructor(private readonly options: { readonly priceOptional?: boolean } = {}) {}

  /** Starts over with the lines that are saved. */
  reset(lines: readonly JobTemplateLine[]): void {
    this.array.clear();
    lines.forEach((line) => {
      this.array.push(this.make(line));
    });
    this.array.markAsPristine();
    this.show();
  }

  /** Adds lines at the end. Labour without a price takes the hourly rate of the shop. */
  append(lines: readonly JobTemplateLine[]): LineForm[] {
    const rate = this.options.priceOptional ? undefined : this.session.shop()?.labourRate;
    const added = lines.map((line) =>
      this.make({
        ...line,
        unitPrice: line.unitPrice ?? (line.kind === 'LABOR' ? rate : undefined),
      }),
    );
    added.forEach((line) => {
      this.array.push(line);
    });
    this.changed();
    return added;
  }

  remove(line: LineForm): void {
    if (isBlank(line)) {
      this.drop([line]);
    } else {
      line.disable();
      this.changed();
    }
  }

  putBack(line: LineForm): void {
    line.enable();
    this.changed();
  }

  /** Takes lines out for good. */
  drop(lines: readonly LineForm[]): void {
    lines.forEach((line) => {
      const index = this.array.controls.indexOf(line);
      if (index >= 0) {
        this.array.removeAt(index);
      }
    });
    this.changed();
  }

  /** Changes places with the next line above or below that is still there. */
  move(line: LineForm, by: 1 | -1): void {
    const from = this.array.controls.indexOf(line);
    const lines = this.array.controls;
    let to = from + by;
    while (lines[to]?.disabled) {
      to += by;
    }
    if (to in lines) {
      this.array.removeAt(from);
      this.array.insert(to, line);
      this.changed();
    }
  }

  /** What is sent. Every line has been checked by now. */
  read<Price>(readPrice: (typed: string) => Price) {
    return this.array.controls
      .filter(({ enabled }) => enabled)
      .map((line) => {
        const { kind, description, quantity, unitPrice } = line.getRawValue();
        return {
          kind,
          description: toLine(description),
          quantity: valueOf(readQuantity(quantity)),
          unitPrice: readPrice(unitPrice),
        };
      });
  }

  /** What stands in the fields, whether it is right or not. */
  text(): LineText[] {
    return this.array.controls.filter(({ enabled }) => enabled).map((line) => line.getRawValue());
  }

  /** Puts it back, in place of what is there. */
  putText(lines: readonly LineText[]): void {
    this.reset([]);
    for (const text of lines) {
      const line = this.make({ kind: text.kind, description: '', quantity: 1 });
      line.setValue(text);
      this.array.push(line);
    }
    this.changed();
  }

  private make({ kind, description, quantity, unitPrice }: JobTemplateLine): LineForm {
    const price = amountRule(() => this.formats.groupMark());
    return this.builder.group({
      kind: this.builder.control(kind),
      description: this.builder.control(description, [required, maxLength(200)]),
      quantity: this.builder.control(this.formats.quantity(quantity), [required, quantityRule]),
      unitPrice: this.builder.control(
        unitPrice === undefined ? '' : this.formats.amount(unitPrice),
        this.options.priceOptional ? price : [required, price],
      ),
    });
  }

  private changed(): void {
    this.array.markAsDirty();
    this.show();
  }

  private show(): void {
    this.shown.set([...this.array.controls]);
  }
}

/** Nothing would be lost with it. */
function isBlank({ controls }: LineForm): boolean {
  return controls.description.value.trim() === '' && controls.unitPrice.pristine;
}
