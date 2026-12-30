import { App } from '@capacitor/app';
import { Location } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { pathOf } from '../core/layout/path-of';
import { Overlays } from '../core/overlays/overlays';
import { Session } from '../core/session/session';
import { Outdated } from './outdated';
import { PhoneLock } from './phone-lock';

/** Android's back button or gesture: first what lies on top of the page, then the page, then the app. */
@Injectable({ providedIn: 'root' })
export class BackButton {
  private readonly location = inject(Location);
  private readonly overlays = inject(Overlays);
  private readonly session = inject(Session);
  private readonly lock = inject(PhoneLock);
  private readonly outdated = inject(Outdated);

  start(): void {
    void App.addListener('backButton', ({ canGoBack }) => {
      this.press(canGoBack);
    });
  }

  private press(canGoBack: boolean): void {
    const covered = this.outdated.yes() || this.lock.state() !== 'open';
    if (!covered && (this.overlays.close() || closedByEscape())) {
      return;
    }
    if (covered || !canGoBack || this.isDoor()) {
      void App.minimizeApp();
    } else {
      this.location.back();
    }
  }

  /** Behind it are only pages of someone who has left. They would lead right back here. */
  private isDoor(): boolean {
    return (
      this.session.status() === 'anonymous' &&
      ['', '/', '/sign-in'].includes(pathOf(this.location.path()))
    );
  }
}

/** Suggestions and results of a search close on Escape, as on a computer. */
function closedByEscape(): boolean {
  const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  return document.activeElement?.dispatchEvent(escape) === false;
}
