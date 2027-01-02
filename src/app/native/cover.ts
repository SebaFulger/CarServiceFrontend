import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Overlays } from '../core/overlays/overlays';
import { Locked } from '../shared/cover/locked';
import { Outdated as OutdatedPage } from '../shared/cover/outdated';
import { Outdated } from './outdated';
import { builtIn } from './page';
import { PhoneCopy } from './phone-copy';
import { PhoneLock } from './phone-lock';
import { PhoneOutbox } from './phone-outbox';

/**
 * What lies over every page and every dialog: the lock, or word that the app is too old. A modal dialog of the browser
 * is on top of everything by itself, and keeps fingers, keys and screen readers away from what is behind it.
 */
@Component({
  selector: 'app-cover',
  imports: [Locked, OutdatedPage],
  template: `
    <dialog #screen (cancel)="$event.preventDefault()" (close)="stayOpen()">
      @if (outdated.yes()) {
        <app-outdated
          [store]="store !== undefined"
          [waiting]="outbox.entries().length"
          [readable]="copy.asOf() !== undefined"
          (openStore)="openStore()"
          (read)="outdated.letRead()"
        />
      } @else if (lock.state() === 'locked') {
        <app-locked
          [failed]="lock.failed()"
          [busy]="lock.asking()"
          (unlock)="lock.unlock()"
          (usePassword)="lock.usePassword()"
        />
      }
    </dialog>
  `,
  styleUrl: './cover.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Cover {
  protected readonly lock = inject(PhoneLock);
  protected readonly outdated = inject(Outdated);
  protected readonly outbox = inject(PhoneOutbox);
  protected readonly copy = inject(PhoneCopy);
  protected readonly store = storePage();
  private readonly overlays = inject(Overlays);
  private readonly screen = viewChild.required<ElementRef<HTMLDialogElement>>('screen');

  constructor() {
    effect(() => {
      const screen = this.screen().nativeElement;
      if (!this.needed()) {
        screen.close();
      } else if (!screen.open) {
        // A dialog of the page would fight for the focus.
        this.overlays.close();
        screen.showModal();
      }
    });
    effect(() => {
      if (this.lock.state() === 'locked' && !this.outdated.yes()) {
        // Asks once. The answer must not lead to the next question.
        untracked(() => void this.lock.unlock());
      }
    });
  }

  /** Pressing Escape twice closes a dialog, whatever the page says. */
  protected stayOpen(): void {
    if (this.needed()) {
      this.screen().nativeElement.showModal();
    }
  }

  protected openStore(): void {
    if (this.store !== undefined) {
      location.assign(this.store);
    }
  }

  private needed(): boolean {
    return this.outdated.yes() || this.lock.state() !== 'open';
  }
}

/** The page of this app in the store of the phone. An app for staging has none. */
function storePage(): string | undefined {
  const [id, page] =
    Capacitor.getPlatform() === 'android'
      ? [builtIn('play-store-id'), 'https://play.google.com/store/apps/details?id=']
      : [builtIn('app-store-id'), 'https://apps.apple.com/app/id'];
  return id === '' ? undefined : page + id;
}
