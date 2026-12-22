import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, TemplateRef } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';

export interface BackLink {
  readonly address: string;
  readonly name: string;
}

/**
 * The frame of every page for people who are signed in: a heading, a way back and the main action.
 * The action stands next to the heading on a desktop and in the dock on a phone.
 */
@Component({
  selector: 'app-page',
  imports: [IonIcon, NgTemplateOutlet, PageHeading],
  templateUrl: './page.html',
  styleUrl: './page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Page {
  readonly heading = input.required<string>();
  /** Left out on the pages of the main menu. */
  readonly back = input<BackLink>();
  readonly action = input<TemplateRef<void>>();

  protected readonly wide = inject(Viewport).wide;
  protected readonly t = inject(Texts).t;
  private readonly visits = inject(Visits);

  constructor() {
    addIcons({ chevronBackOutline });
  }

  protected goBack(event: MouseEvent, { address }: BackLink): void {
    // With one of these keys the browser opens a new tab or window by itself.
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      void this.visits.returnTo(address);
    }
  }
}
