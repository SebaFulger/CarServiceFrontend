import {
  afterNextRender,
  computed,
  Directive,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor } from '@angular/forms';
import { Loader } from '../../core/api/loader';
import { Viewport } from '../../core/layout/viewport';
import { Field } from '../forms/field';
import { toOptionalLine } from '../forms/validators';
import { Suggestions } from './suggestions';

/** How many are offered at once. Whoever is not among them needs a few more letters. */
const CHOICES = 8;

/**
 * Finds one of many while someone types, and takes the place of a select in a form. Each picker has its own
 * template, with `#changeButton` beside what was chosen.
 */
@Directive({ host: { '[class.searching]': 'open()' } })
export abstract class Combobox<Item extends Value, Value>
  extends Suggestions<Item>
  implements ControlValueAccessor
{
  protected readonly field = inject(Field);
  private readonly wide = inject(Viewport).wide;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly pageInjector = inject(Injector);

  protected readonly chosen = signal<Value | null>(null);

  /** What to ask the API for. Nothing as long as the list is closed. */
  protected readonly query = computed(() =>
    this.open()
      ? {
          q: toOptionalLine(this.search()),
          sort: 'CREATED_AT' as const,
          direction: 'DESC' as const,
          page: 0,
          size: CHOICES,
        }
      : undefined,
  );
  protected abstract override readonly found: Loader<{ readonly items: readonly Item[] }>;
  protected readonly items = computed(() => this.found.data()?.items ?? []);

  private readonly changeButton = viewChild<ElementRef<HTMLButtonElement>>('changeButton');
  protected tellForm: (value: Value | null) => void = () => undefined;
  protected left: () => void = () => undefined;

  writeValue(value: Value | null): void {
    this.chosen.set(value);
  }

  registerOnChange(tell: (value: Value | null) => void): void {
    this.tellForm = tell;
  }

  registerOnTouched(tell: () => void): void {
    this.left = tell;
  }

  protected override show(): void {
    if (this.open()) {
      return;
    }
    super.show();
    if (!this.wide()) {
      // The keyboard of a phone covers the lower half of the screen, and with it the list.
      afterNextRender(
        () => {
          this.host.parentElement?.scrollIntoView({ block: 'start' });
        },
        { injector: this.pageInjector },
      );
    }
  }

  protected choose(value: Value): void {
    this.set(value);
    this.text.set('');
    this.close();
    // The input goes away with the focus, and not every browser reports that as leaving it.
    this.left();
    this.focusAfterRender(() => this.changeButton());
  }

  protected change(): void {
    this.set(null);
    this.focus();
  }

  private set(value: Value | null): void {
    this.chosen.set(value);
    this.tellForm(value);
  }
}
