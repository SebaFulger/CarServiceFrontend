import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, ReactiveFormsModule } from '@angular/forms';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, arrowDownOutline, arrowUpOutline, trashOutline } from 'ionicons/icons';
import { WorkLineKind } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { KIND_TEXTS } from '../../core/i18n/work-texts';
import { Viewport } from '../../core/layout/viewport';
import { Field, FieldMessages } from '../forms/field';
import { FieldControl } from '../forms/field-control';
import { FormFields } from '../forms/form-fields';
import { readAmount, readQuantity, tidy } from '../forms/numbers';
import { LineEditor, LineForm } from './line-editor';

/** What can be wrong with all the lines together. */
const PROBLEMS: Partial<Record<string, TextKey>> = {
  TOO_LONG: 'lines.full',
  OUT_OF_RANGE: 'lines.totalRange',
};

/**
 * The lines of a `LineEditor`: a card for each on a phone, a row for each on a desktop. Nothing is added up
 * here, because only the server does that (ADR 0003).
 */
@Component({
  selector: 'app-work-lines',
  imports: [Field, FieldControl, IonIcon, ReactiveFormsModule],
  templateUrl: './work-lines.html',
  styleUrl: './work-lines.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkLines implements OnInit {
  readonly editor = input.required<LineEditor>();
  readonly priceOptional = input(false);

  protected readonly wide = inject(Viewport).wide;
  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly fields = inject(FormFields);
  private readonly changes = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly kinds = Object.keys(KIND_TEXTS) as WorkLineKind[];
  protected readonly kindTexts = KIND_TEXTS;
  protected readonly addTexts: Record<WorkLineKind, TextKey> = {
    LABOR: 'lines.addLabour',
    PART: 'lines.addPart',
  };
  protected readonly quantityMessages: FieldMessages = {
    INVALID_FORMAT: 'lines.quantityFormat',
    OUT_OF_RANGE: 'lines.quantityRange',
    TOO_MANY_DECIMALS: 'lines.quantityDecimals',
  };
  protected readonly priceMessages: FieldMessages = {
    INVALID_FORMAT: 'lines.priceFormat',
    OUT_OF_RANGE: 'lines.priceRange',
  };
  protected readonly priceLabel = computed(() =>
    this.t('lines.price', { currency: this.formats.currencyName() }),
  );
  /** What only the server can say about all of them together. */
  protected readonly problem = signal<TextKey | undefined>(undefined);
  /** What a button has done, for those who do not see it. */
  protected readonly said = signal('');

  constructor() {
    addIcons({ addOutline, arrowDownOutline, arrowUpOutline, trashOutline });
  }

  ngOnInit(): void {
    const { array } = this.editor();
    const field = { isFor: (control: AbstractControl) => control === array };
    this.fields.add(field);
    this.destroyRef.onDestroy(() => {
      this.fields.remove(field);
    });
    array.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const code = Object.keys(array.errors ?? {}).at(0);
      this.problem.set(code === undefined ? undefined : (PROBLEMS[code] ?? 'field.invalidFormat'));
    });
  }

  /** The place among those that are still there. */
  protected numberOf(index: number): number {
    return this.editor()
      .rows()
      .slice(0, index + 1)
      .filter(({ enabled }) => enabled).length;
  }

  protected nameOf({ controls }: LineForm): string {
    return controls.description.value.trim() || this.t(KIND_TEXTS[controls.kind.value]);
  }

  protected add(kind: WorkLineKind): void {
    if (!this.editor().full()) {
      this.editor().append([{ kind, description: '', quantity: 1 }]);
      this.focus(this.editor().rows().length - 1, 'input');
    }
  }

  protected remove(line: LineForm, index: number): void {
    const before = this.editor().rows().length;
    this.editor().remove(line);
    if (this.editor().rows().length === before) {
      this.focus(index, 'button');
    } else {
      this.drawAndFocus('.add button');
    }
  }

  protected putBack(line: LineForm, index: number): void {
    if (!this.editor().full()) {
      this.editor().putBack(line);
      this.focus(index, 'input');
    }
  }

  protected move(line: LineForm, by: 1 | -1): void {
    // The browser takes the focus from an element that changes places.
    const pressed = document.activeElement;
    this.editor().move(line, by);
    const number = this.numberOf(this.editor().rows().indexOf(line));
    this.said.set(this.t('lines.moved', { number, count: this.editor().count() }));
    this.changes.detectChanges();
    (pressed as HTMLElement | null)?.focus();
  }

  /** Enter leads to the next field, and from the last one to a new line. It does not send the form. */
  protected goOn(event: Event, line: LineForm): void {
    event.preventDefault();
    const inputs = [...this.host.querySelectorAll<HTMLInputElement>('ol input')];
    const next = inputs.at(inputs.indexOf(event.target as HTMLInputElement) + 1);
    if (next === undefined) {
      this.add(line.controls.kind.value);
    } else {
      next.focus();
      next.select();
    }
  }

  protected tidyQuantity({ controls: { quantity } }: LineForm): void {
    tidy(quantity, readQuantity(quantity.value), (value) => this.formats.quantity(value));
  }

  protected tidyPrice({ controls: { unitPrice } }: LineForm): void {
    const reading = readAmount(unitPrice.value, this.formats.groupMark());
    tidy(unitPrice, reading, (value) => this.formats.amount(value));
  }

  private focus(index: number, what: 'input' | 'button'): void {
    this.drawAndFocus(`ol > li:nth-child(${index + 1}) ${what}`);
  }

  /** At once, and not with the next frame: a phone opens its keyboard only for what a tap itself has focused. */
  private drawAndFocus(selector: string): void {
    this.changes.detectChanges();
    this.host.querySelector<HTMLElement>(selector)?.focus();
  }
}
