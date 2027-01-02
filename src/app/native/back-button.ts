import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Location } from '@angular/common';
import { effect, inject, Injectable } from '@angular/core';
import { pathOf } from '../core/layout/path-of';
import { Overlays } from '../core/overlays/overlays';
import { Session } from '../core/session/session';
import { AppWindow } from './app-window';
import { Outdated } from './outdated';
import { PhoneLock } from './phone-lock';

/** The web view says nothing if it has not gone back. The button must not wait for that for ever. */
const PATIENCE_MS = 1000;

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
  /** Where in the history this person came in. What lies before it is of somebody else. */
  private door = 0;
  /** Until then going back has been asked for and may not have happened yet. */
  private goingUntil = 0;

  /** Call it once, where effects can be made. */
  start(): void {
    effect(() => {
      // The history of the web view goes on for whoever comes next, and nobody can take anything out of it.
      this.session.status();
      this.door = this.place();
    });
    this.location.subscribe(() => {
      this.goingUntil = 0;
    });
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
    } else if (performance.now() >= this.goingUntil) {
      // A second press would see the same page, and together they could lead past the door.
      letGoOfField();
      this.goingUntil = performance.now() + PATIENCE_MS;
      this.location.back();
    }
  }

  /** The router numbers the entries of the history, and a number stays with its entry whatever replaces the page. */
  private place(): number {
    return (this.location.getState() as { ɵrouterPageId?: number } | null)?.ɵrouterPageId ?? 0;
  }

  /** Behind it are only pages of someone who has left, or from before they signed in. */
  private isDoor(): boolean {
    return this.session.status() === 'anonymous'
      ? ['', '/', '/sign-in'].includes(pathOf(this.location.path()))
      : this.place() <= this.door;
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
