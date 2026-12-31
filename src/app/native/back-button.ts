import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Location } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { pathOf } from '../core/layout/path-of';
import { Visits } from '../core/layout/visits';
import { Overlays } from '../core/overlays/overlays';
import { Session } from '../core/session/session';
import { AppWindow } from './app-window';
import { Outdated } from './outdated';
import { PhoneLock } from './phone-lock';

/** Whoever is signed in is sent from these to the first page. */
const FOR_STRANGERS = ['/', '/sign-in', '/register', '/forgot-password'];

/**
 * The back button or gesture of Android, and a swipe from the edge on iOS: first what lies on top of the page, then the
 * page, and on Android the app.
 */
@Injectable({ providedIn: 'root' })
export class BackButton {
  private readonly location = inject(Location);
  private readonly overlays = inject(Overlays);
  private readonly session = inject(Session);
  private readonly lock = inject(PhoneLock);
  private readonly outdated = inject(Outdated);
  private readonly visits = inject(Visits);

  start(): void {
    const press = ({ canGoBack }: { canGoBack: boolean }) => {
      this.press(canGoBack);
    };
    void App.addListener('backButton', press);
    void AppWindow.addListener('back', press);
  }

  private press(canGoBack: boolean): void {
    const covered = this.outdated.yes() || this.lock.state() !== 'open';
    if (!covered && (this.overlays.close() || closedByEscape())) {
      return;
    }
    if (covered || !canGoBack || this.isDoor()) {
      if (Capacitor.getPlatform() === 'android') {
        void App.minimizeApp();
      }
    } else {
      letGoOfField();
      this.location.back();
    }
  }

  /** Behind it are only pages that lead right back here: of someone who has left, or from before they signed in. */
  private isDoor(): boolean {
    return this.session.status() === 'anonymous'
      ? ['', '/', '/sign-in'].includes(pathOf(this.location.path()))
      : FOR_STRANGERS.some((path) => this.visits.isBehind(path));
  }
}

/**
 * The keyboard is closed by now, or "back" would have closed that and not come here. If the page asks whether to leave, the
 * focus would return to the field with the answer and open the keyboard again, and the next "back" would only close that. So
 * it returns to the heading, where it also goes on a new page.
 */
function letGoOfField(): void {
  const { activeElement } = document;
  if (activeElement instanceof HTMLElement && activeElement.matches('input, textarea')) {
    activeElement.blur();
    document.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }
}

/** Suggestions and results of a search close on Escape, as on a computer. */
function closedByEscape(): boolean {
  const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  return document.activeElement?.dispatchEvent(escape) === false;
}
