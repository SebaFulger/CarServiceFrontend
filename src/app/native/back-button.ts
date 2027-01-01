import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Location } from '@angular/common';
import { effect, inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { pathOf } from '../core/layout/path-of';
import { Overlays } from '../core/overlays/overlays';
import { Session } from '../core/session/session';
import { AppWindow } from './app-window';
import { Outdated } from './outdated';
import { PhoneLock } from './phone-lock';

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
  private readonly router = inject(Router);
  /** How many pages lie behind this one that the same person has opened since they came. */
  private behind = 0;

  /** Call it once, where effects can be made. */
  start(): void {
    effect(() => {
      // The history of the web view goes on for whoever comes next, and nobody can take anything out of it.
      this.session.status();
      this.behind = 0;
    });
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => {
      this.count();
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
    } else {
      letGoOfField();
      this.location.back();
    }
  }

  private count(): void {
    const { trigger, previousNavigation, extras } = this.router.currentNavigation() ?? {};
    if (trigger === 'popstate') {
      this.behind = Math.max(0, this.behind - 1);
    } else if (previousNavigation && extras?.replaceUrl !== true && !extras?.skipLocationChange) {
      this.behind++;
    }
  }

  /** Behind it are only pages of someone who has left, or from before they signed in. */
  private isDoor(): boolean {
    return this.session.status() === 'anonymous'
      ? ['', '/', '/sign-in'].includes(pathOf(this.location.path()))
      : this.behind === 0;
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
