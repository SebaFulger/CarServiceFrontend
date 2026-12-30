import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, TemplateRef } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, searchOutline } from 'ionicons/icons';
import { OFFLINE_COPY } from '../../core/device/offline-copy';
import { OUTBOX } from '../../core/device/outbox';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { Viewport } from '../../core/layout/viewport';
import { Visits } from '../../core/layout/visits';
import { SignalLine } from '../signal-line/signal-line';

interface BackLink {
  readonly address: string;
  readonly name: string;
}

/**
 * The frame of every page for people who are signed in: a heading, a way back and the main action.
 * The action stands next to the heading on a desktop and in the dock on a phone.
 */
@Component({
  selector: 'app-page',
  imports: [IonIcon, NgTemplateOutlet, PageHeading, RouterLink, SignalLine],
  templateUrl: './page.html',
  styleUrl: './page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Page {
  readonly heading = input.required<string>();
  /** Left out on the pages of the main menu. */
  readonly back = input<BackLink>();
  readonly action = input<TemplateRef<void>>();
  /** On a phone the pages of the main menu lead to the search. On a desktop it is always there. */
  readonly searchable = input(true);

  protected readonly wide = inject(Viewport).wide;
  protected readonly t = inject(Texts).t;
  private readonly visits = inject(Visits);
  /** Browsers keep nothing, so they have nothing to say about it. */
  protected readonly ofPhone = inject(OFFLINE_COPY) !== null || inject(OUTBOX) !== null;

  constructor() {
    addIcons({ chevronBackOutline, searchOutline });
  }

  protected goBack(event: MouseEvent, { address }: BackLink): void {
    // With one of these keys the browser opens a new tab or window by itself.
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      void this.visits.returnTo(address);
    }
  }
}
