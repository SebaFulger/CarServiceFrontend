import {
  afterNextRender,
  computed,
  Directive,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ControlValueAccessor } from '@angular/forms';
import { debounceTime } from 'rxjs';
import { Loader } from '../../core/api/loader';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { Field } from '../forms/field';
import { toOptionalLine } from '../forms/validators';
import { MAX_SEARCH_LENGTH, SEARCH_PAUSE_MS } from '../search-field/search-limits';

/** How many are offered at once. Whoever is not among them needs a few more letters. */
const CHOICES = 8;

/**
 * Finds one of many while someone types, and takes the place of a select in a form. Follows the ARIA
 * combobox pattern: the input keeps the focus, and the arrow keys walk through what was found. Each
 * picker has its own template, with `#box` on the input and `#changeButton` beside what was chosen.
 */
@Directive({ host: { '[class.searching]': 'open()' } })
export abstract class Combobox<Item extends Value, Value> implements ControlValueAccessor {
  protected readonly field = inject(Field);
  protected readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly problemTexts = inject(ProblemTexts);
  private readonly injector = inject(Injector);
  private readonly wide = inject(Viewport).wide;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly maxLength = MAX_SEARCH_LENGTH;
  protected readonly listId = `${this.field.id}-list`;
  protected readonly chosen = signal<Value | null>(null);
  protected readonly open = signal(false);
  protected readonly text = signal('');
  private readonly search = toSignal(toObservable(this.text).pipe(debounceTime(SEARCH_PAUSE_MS)), {
    initialValue: '',
  });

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
  protected abstract readonly found: Loader<{ readonly items: readonly Item[] }>;
  protected readonly items = computed(() => this.found.data()?.items ?? []);
  /** Everything the arrow keys can reach. A picker may offer more than what was found. */
  protected readonly optionCount: Signal<number> = computed(() => this.items().length);
  /** The option that the arrow keys have reached. It means nothing in a new list. */
  protected readonly active = linkedSignal<readonly Item[], number | undefined>({
    source: this.items,
    computation: () => undefined,
  });

  /** Read out in any case, and shown when there is nothing to choose from. */
  protected readonly status = computed(() => {
    const problem = this.found.problem();
    if (!this.open()) {
      return '';
    }
    if (problem !== undefined) {
      return this.problemTexts.describe(problem);
    }
    return this.found.loading() ? this.t('picker.searching') : this.describe(this.items().length);
  });

  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  private readonly changeButton = viewChild<ElementRef<HTMLButtonElement>>('changeButton');
  protected tellForm: (value: Value | null) => void = () => undefined;
  protected left: () => void = () => undefined;

  /** Says how many were found. */
  protected abstract describe(count: number): string;
  /**
   * Carries out the option at this place in the list, for the keyboard. A click has to name what it is on:
   * the next list may be here already, and not on the screen yet.
   */
  protected abstract take(index: number): void;

  writeValue(value: Value | null): void {
    this.chosen.set(value);
  }

  registerOnChange(tell: (value: Value | null) => void): void {
    this.tellForm = tell;
  }

  registerOnTouched(tell: () => void): void {
    this.left = tell;
  }

  /** For whoever puts this picker in the place of something that had the focus. */
  focus(): void {
    this.focusAfterRender(() => this.box());
  }

  protected type(text: string): void {
    this.text.set(text);
    this.active.set(undefined);
    this.show();
  }

  protected show(): void {
    if (this.open()) {
      return;
    }
    this.open.set(true);
    if (!this.wide()) {
      // The keyboard of a phone covers the lower half of the screen, and with it the list.
      afterNextRender(
        () => {
          this.host.parentElement?.scrollIntoView({ block: 'start' });
        },
        { injector: this.injector },
      );
    }
  }

  protected close(): void {
    this.open.set(false);
    this.active.set(undefined);
  }

  protected press(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        this.step(event.key === 'ArrowDown' ? 1 : -1);
        break;
      case 'Enter': {
        // Enter must not send the form while someone is still searching.
        event.preventDefault();
        const index = this.meant();
        if (this.open() && index !== undefined) {
          this.take(index);
        }
        break;
      }
      case 'Escape':
        this.close();
        break;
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

  protected optionId(index: number): string {
    return `${this.listId}-${index}`;
  }

  /** The option under the arrow keys, or the only one, as long as it answers what is typed. */
  private meant(): number | undefined {
    const answered = !this.found.loading() && this.search() === this.text();
    const only = answered && this.items().length <= 1 && this.optionCount() > 0;
    return this.active() ?? (only ? 0 : undefined);
  }

  private set(value: Value | null): void {
    this.chosen.set(value);
    this.tellForm(value);
  }

  private step(by: 1 | -1): void {
    this.show();
    const count = this.optionCount();
    if (count > 0) {
      const start = by === 1 ? -1 : count;
      const next = ((this.active() ?? start) + by + count) % count;
      this.active.set(next);
      document.getElementById(this.optionId(next))?.scrollIntoView({ block: 'nearest' });
    }
  }

  /** What had the focus has just been replaced by something else. */
  private focusAfterRender(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
}
