import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { createOutline, ellipsisVerticalOutline, timeOutline, trashOutline } from 'ionicons/icons';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { MenuItem, Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';

/**
 * Changing and deleting what a page shows, and who has done that so far, for those who may: buttons next
 * to the heading on a desktop, a menu on a phone.
 */
@Component({
  selector: 'app-item-actions',
  imports: [IonIcon, RouterLink],
  template: `
    @if (!session.canEdit()) {
      <!-- Nothing to offer. -->
    } @else if (wide()) {
      @if (session.isOwner()) {
        @if (subjectId(); as subjectId) {
          <a
            class="icon-button"
            routerLink="/audit-log"
            [queryParams]="{ subjectId }"
            [title]="t('log.ofThis')"
            [attr.aria-label]="t('log.ofThis')"
          >
            <ion-icon name="time-outline" aria-hidden="true" />
          </a>
        }
        @if (deleteText(); as text) {
          <button
            class="button button-danger"
            type="button"
            [attr.aria-disabled]="busy() || null"
            (click)="delete.emit()"
          >
            {{ text }}
          </button>
        }
      }
      @if (other(); as other) {
        <button
          class="button button-quiet"
          type="button"
          [attr.aria-disabled]="busy() || null"
          (click)="otherChosen.emit()"
        >
          {{ other.text }}
        </button>
      }
      @if (edit(); as edit) {
        <a class="button button-quiet" [routerLink]="edit.address">{{ edit.text }}</a>
      }
    } @else {
      <button
        class="icon-button"
        type="button"
        aria-haspopup="dialog"
        [attr.aria-label]="t('action.more')"
        (click)="openMenu()"
      >
        <ion-icon name="ellipsis-vertical-outline" aria-hidden="true" />
      </button>
    }
  `,
  styleUrl: './item-actions.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ItemActions {
  /** What the menu is about, for example the plate. */
  readonly heading = input.required<string>();
  /** What the log is asked for, when an owner wants to know who changed it. Left out for what is in no log yet. */
  readonly subjectId = input<string>();
  /** Left out where the page itself is the form. */
  readonly edit = input<{ readonly text: string; readonly address: string }>();
  /** Left out where nothing can be deleted. */
  readonly deleteText = input<string>();
  /** Something else that everyone who may edit can do, and can undo. */
  readonly other = input<{ readonly text: string; readonly icon: string }>();
  /** One of them is under way. */
  readonly busy = input.required<boolean>();
  readonly delete = output();
  readonly otherChosen = output();

  protected readonly session = inject(Session);
  protected readonly wide = inject(Viewport).wide;
  protected readonly t = inject(Texts).t;
  private readonly overlays = inject(Overlays);
  private readonly router = inject(Router);

  constructor() {
    addIcons({ createOutline, ellipsisVerticalOutline, timeOutline, trashOutline });
  }

  protected async openMenu(): Promise<void> {
    const edit = this.edit();
    const other = this.other();
    const deleteText = this.deleteText();
    const items: MenuItem<'edit' | 'other' | 'log' | 'delete'>[] = [];
    if (edit !== undefined) {
      items.push({ id: 'edit', text: edit.text, icon: 'create-outline' });
    }
    if (other !== undefined) {
      items.push({ id: 'other', ...other });
    }
    if (this.session.isOwner()) {
      if (this.subjectId() !== undefined) {
        items.push({ id: 'log', text: this.t('log.ofThis'), icon: 'time-outline' });
      }
      if (deleteText !== undefined) {
        items.push({ id: 'delete', text: deleteText, icon: 'trash-outline', destructive: true });
      }
    }
    const choice = await this.overlays.choose(this.heading(), items);
    if (choice === 'edit' && edit !== undefined) {
      await this.router.navigateByUrl(edit.address);
    } else if (choice === 'other') {
      this.otherChosen.emit();
    } else if (choice === 'log') {
      await this.router.navigate(['/audit-log'], { queryParams: { subjectId: this.subjectId() } });
    } else if (choice === 'delete') {
      this.delete.emit();
    }
  }
}
