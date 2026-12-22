import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { createOutline, ellipsisVerticalOutline, trashOutline } from 'ionicons/icons';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { MenuItem, Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';

/**
 * Changing and deleting what a page shows, for those who may: buttons next to the heading on a desktop,
 * a menu on a phone.
 */
@Component({
  selector: 'app-item-actions',
  imports: [IonIcon, RouterLink],
  template: `
    @if (!session.canEdit()) {
      <!-- Nothing to offer. -->
    } @else if (wide()) {
      @if (session.isOwner()) {
        <button
          class="button button-danger"
          type="button"
          [attr.aria-disabled]="busy() || null"
          (click)="delete.emit()"
        >
          {{ deleteText() }}
        </button>
      }
      <a class="button button-quiet" [routerLink]="editAddress()">{{ editText() }}</a>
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
  readonly editText = input.required<string>();
  readonly editAddress = input.required<string>();
  readonly deleteText = input.required<string>();
  /** The deletion is under way. */
  readonly busy = input.required<boolean>();
  readonly delete = output();

  protected readonly session = inject(Session);
  protected readonly wide = inject(Viewport).wide;
  protected readonly t = inject(Texts).t;
  private readonly overlays = inject(Overlays);
  private readonly router = inject(Router);

  constructor() {
    addIcons({ createOutline, ellipsisVerticalOutline, trashOutline });
  }

  protected async openMenu(): Promise<void> {
    const items: MenuItem<'edit' | 'delete'>[] = [
      { id: 'edit', text: this.editText(), icon: 'create-outline' },
    ];
    if (this.session.isOwner()) {
      items.push({
        id: 'delete',
        text: this.deleteText(),
        icon: 'trash-outline',
        destructive: true,
      });
    }
    const choice = await this.overlays.choose(this.heading(), items);
    if (choice === 'edit') {
      await this.router.navigateByUrl(this.editAddress());
    } else if (choice === 'delete') {
      this.delete.emit();
    }
  }
}
