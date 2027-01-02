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
  WritableSignal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime } from 'rxjs';
import { Loader } from '../../core/api/loader';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { MAX_SEARCH_LENGTH, SEARCH_PAUSE_MS } from '../search-field/search-limits';

let instances = 0;

/**
 * Offers what was found while someone types. Follows the ARIA combobox pattern: the input keeps the focus,
 * and the arrow keys walk through the list. Each template has `#box` on its input.
 */
@Directive()
export abstract class Suggestions<Item> {
  protected readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly problemTexts = inject(ProblemTexts);
  private readonly injector = inject(Injector);

  protected readonly maxLength = MAX_SEARCH_LENGTH;
  protected readonly listId = `suggestions-${instances++}`;
  protected readonly open = signal(false);
  protected readonly text = this.startingText();
  /** What is typed, once nobody has typed for a moment. */
  protected readonly search = toSignal(
    toObservable(this.text).pipe(debounceTime(SEARCH_PAUSE_MS)),
    { initialValue: '' },
  );

  protected abstract readonly found: Loader<unknown>;
  protected abstract readonly items: Signal<readonly Item[]>;
  /** Everything the arrow keys can reach. There may be more to choose from than what was found. */
  protected readonly optionCount: Signal<number> = computed(() => this.items().length);
  /** The option that the arrow keys have reached. It means nothing in a new list. */
  protected readonly active = linkedSignal<readonly Item[], number | undefined>({
    source: () => this.items(),
    computation: () => undefined,
  });

  /** Read out in any case, and shown when there is nothing to choose from. */
  protected readonly status = computed(() => {
    const problem = this.found.problem();
    if (!this.open()) {
      return '';
    }
    const hint = this.hint();
    if (hint !== undefined) {
      return hint;
    }
    if (problem !== undefined) {
      return this.problemTexts.describe(problem);
    }
    return this.found.loading() ? this.t('picker.searching') : this.describe(this.items().length);
  });

  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');

  /** Where the text is kept. A method, because the fields of a derived class do not exist yet. */
  protected startingText(): WritableSignal<string> {
    return signal('');
  }

  /** What to say as long as too little is typed to search for. */
  protected hint(): string | undefined {
    return undefined;
  }

  /** Says how many were found. */
  protected abstract describe(count: number): string;
  /**
   * Carries out the option at this place in the list, for the keyboard. A click has to name what it is on:
   * the next list may be here already, and not on the screen yet.
   */
  protected abstract take(index: number): void;

  /** For whoever puts this in the place of something that had the focus. */
  focus(): void {
    this.focusAfterRender(() => this.box());
  }

  protected type(text: string): void {
    this.text.set(text);
    this.active.set(undefined);
    this.show();
  }

  protected show(): void {
    this.open.set(true);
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
        // Enter must not send a form while someone is still searching.
        event.preventDefault();
        const index = this.meant();
        if (this.open() && index !== undefined) {
          this.take(index);
        }
        break;
      }
      case 'Escape': {
        const wasOpen = this.open();
        this.close();
        if (wasOpen && !this.open()) {
          // The button of an Android phone that leads back asks this way whether there is still something to close.
          event.preventDefault();
        }
        break;
      }
    }
  }

  protected optionId(index: number): string {
    return `${this.listId}-${index}`;
  }

  /** What had the focus has just been replaced by something else. */
  protected focusAfterRender(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }

  /** The option under the arrow keys, or the only one, as long as it answers what is typed. */
  private meant(): number | undefined {
    const answered = !this.found.loading() && this.search() === this.text();
    const only = answered && this.items().length <= 1 && this.optionCount() > 0;
    return this.active() ?? (only ? 0 : undefined);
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
}
