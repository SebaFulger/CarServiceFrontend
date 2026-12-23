import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { searchOutline } from 'ionicons/icons';
import { map, of, Subject, switchMap, timer } from 'rxjs';
import { MAX_SEARCH_LENGTH, SEARCH_PAUSE_MS } from './search-limits';

/** Searches while the person types, after a short pause, or at once with Enter. */
@Component({
  selector: 'app-search-field',
  imports: [IonIcon],
  template: `
    <ion-icon name="search-outline" aria-hidden="true" />
    <input
      #box
      class="control"
      type="search"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      enterkeyhint="search"
      [attr.aria-label]="label()"
      [placeholder]="label()"
      [maxLength]="maxLength"
      [value]="text()"
      (input)="typed.next({ text: box.value, now: false })"
      (keydown.enter)="typed.next({ text: box.value, now: true })"
    />
  `,
  styleUrl: './search-field.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchField {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly searched = output<string>();

  protected readonly maxLength = MAX_SEARCH_LENGTH;
  protected readonly text = signal('');
  protected readonly typed = new Subject<{ readonly text: string; readonly now: boolean }>();
  private sent = '';

  constructor() {
    addIcons({ searchOutline });
    effect(() => {
      // Our own search comes back through the address. By then the person may have typed on.
      const value = this.value();
      if (value !== this.sent) {
        this.sent = value;
        this.text.set(value);
      }
    });
    this.typed
      .pipe(
        switchMap(({ text, now }) =>
          now ? of(text) : timer(SEARCH_PAUSE_MS).pipe(map(() => text)),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((text) => {
        if (text !== this.sent) {
          this.sent = text;
          this.text.set(text);
          this.searched.emit(text);
        }
      });
  }
}
