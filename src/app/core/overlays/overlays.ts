import { afterNextRender, DestroyRef, effect, inject, Injectable, Injector } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import type { OverlayEventDetail } from '@ionic/core';
import { filter } from 'rxjs';
import { downloadProblem } from '../api/problem';
import { ProblemTexts } from '../i18n/problem-texts';
import { Texts } from '../i18n/texts';
import { Viewport } from '../layout/viewport';
import { Session } from '../session/session';

interface Question {
  readonly title: string;
  readonly text: string;
  /** Says what happens, for example "Șterge mașina". */
  readonly confirm: string;
  /** Says what happens otherwise, where "Renunță" could be misread. */
  readonly cancel?: string;
  /** Something is lost for good. */
  readonly destructive?: boolean;
}

export interface MenuItem<Id extends string> {
  readonly id: Id;
  readonly text: string;
  readonly icon: string;
  readonly destructive?: boolean;
}

type Ionic = typeof import('./ionic-overlays');
type Overlay = HTMLIonAlertElement | HTMLIonActionSheetElement;

const TOAST_MS = 5000;

/** Dialogs, menus and short messages. Ionic is loaded on first use, or ahead of it by `preload`. */
@Injectable({ providedIn: 'root' })
export class Overlays {
  private readonly injector = inject(Injector);
  private readonly app = inject(DestroyRef);
  private readonly t = inject(Texts).t;
  private readonly problemTexts = inject(ProblemTexts);
  private readonly wide = inject(Viewport).wide;
  private readonly session = inject(Session);
  private ionic?: Promise<Ionic>;
  /** The dialog or menu that is open or on its way. */
  private current?: { overlay?: Overlay };
  private toast?: HTMLIonToastElement;

  constructor() {
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        // What was asked belongs to the page that is being left. On a phone, "back" even means "no".
        this.close();
      });
    effect(() => {
      // The next person must not read what the last one has saved or deleted.
      if (this.session.status() === 'anonymous') {
        void this.toast?.dismiss();
      }
    });
  }

  /** A phone that loses its signal later can still ask and tell. */
  preload(): void {
    this.load().catch(() => undefined);
  }

  /** Resolves to true only if the user confirms. Escape, a tap outside and leaving the page mean no. */
  async confirm({ title, text, confirm, cancel, destructive }: Question): Promise<boolean> {
    const { role } = await this.show(
      ({ AlertController }) =>
        this.injector.get(AlertController).create({
          cssClass: 'dialog',
          header: title,
          message: text,
          buttons: [
            { text: cancel ?? this.t('action.cancel'), role: 'cancel' },
            { text: confirm, role: destructive ? 'destructive' : 'confirm' },
          ],
        }),
      // The question must be asked even if our own dialog could not be downloaded.
      () => ({ role: window.confirm(`${title}\n\n${text}`) ? 'confirm' : 'cancel' }),
    );
    return role === 'confirm' || role === 'destructive';
  }

  /** Takes back a question or a menu, which then means "no". Returns false if there was none. */
  close(): boolean {
    const { current } = this;
    void current?.overlay?.dismiss();
    this.current = undefined;
    return current !== undefined;
  }

  /** A sheet at the bottom of the screen, where the thumb is. */
  async choose<Id extends string>(
    title: string,
    items: readonly MenuItem<Id>[],
  ): Promise<Id | undefined> {
    const { data } = await this.show<Id>(
      ({ ActionSheetController }) =>
        this.injector.get(ActionSheetController).create({
          cssClass: 'menu',
          header: title,
          buttons: [
            ...items.map(({ id, text, icon, destructive }) => ({
              text,
              icon,
              data: id,
              role: destructive ? 'destructive' : 'selected',
            })),
            { text: this.t('action.cancel'), role: 'cancel', icon: 'close-outline' },
          ],
        }),
      () => {
        window.alert(this.problemTexts.describe(downloadProblem()));
        return {};
      },
    );
    return data;
  }

  /** Says briefly that something has happened. Never the only place for something important. */
  async notify(message: string): Promise<void> {
    const { sitting } = this.session;
    let ionic;
    try {
      ionic = await this.load();
    } catch {
      // Without a word it would look as if nothing had been pressed.
      window.alert(message);
      return;
    }
    if (this.app.destroyed) {
      return;
    }
    // Often the page has only just opened. Its dock has to be there, or the message would cover it.
    await new Promise<void>((drawn) => {
      afterNextRender(
        {
          read: () => {
            drawn();
          },
        },
        { injector: this.injector },
      );
    });
    void this.toast?.dismiss();
    const toast = await this.injector.get(ionic.ToastController).create({
      message,
      duration: TOAST_MS,
      position: 'bottom',
      positionAnchor: this.wide() ? undefined : lowestBar(),
      swipeGesture: 'vertical',
    });
    if (sitting.aborted) {
      toast.remove();
      return;
    }
    this.toast = toast;
    await toast.present();
  }

  /** Shows one dialog or menu at a time. The second tap of a double tap opens nothing and means "no". */
  private async show<Data>(
    create: (ionic: Ionic) => Promise<Overlay>,
    withoutIonic: () => OverlayEventDetail<Data>,
  ): Promise<OverlayEventDetail<Data>> {
    if (this.current !== undefined) {
      return {};
    }
    const mine: { overlay?: Overlay } = {};
    this.current = mine;
    try {
      const ionic = await this.load().catch(() => undefined);
      const overlay = ionic && (await create(ionic));
      if (this.current !== mine) {
        // The page has been left before the question could appear.
        overlay?.remove();
        return {};
      }
      if (overlay === undefined) {
        return withoutIonic();
      }
      mine.overlay = overlay;
      const opener = document.activeElement;
      overlay.addEventListener('didDismiss', () => {
        giveFocusBack(overlay, opener);
      });
      await overlay.present();
      // With enlarged text the message may have to be scrolled, also by those who use a keyboard.
      const message = overlay.querySelector<HTMLElement>('.alert-message');
      if (message !== null && message.scrollHeight > message.clientHeight) {
        message.tabIndex = 0;
      }
      // Enter on a question must not do harm.
      overlay.querySelector<HTMLElement>('.alert-button-role-cancel')?.focus();
      return await overlay.onDidDismiss<Data>();
    } finally {
      if (this.current === mine) {
        this.current = undefined;
      }
    }
  }

  private load(): Promise<Ionic> {
    this.ionic ??= import('./ionic-overlays').catch((error: unknown) => {
      this.ionic = undefined;
      throw error;
    });
    return this.ionic;
  }
}

/** Ionic would do this right afterwards, and scroll to where the focus is. Whoever stays on a page keeps their place in it. */
function giveFocusBack(overlay: Overlay, opener: Element | null): void {
  const { activeElement } = document;
  if (
    opener instanceof HTMLElement &&
    (activeElement === document.body || overlay.contains(activeElement))
  ) {
    opener.focus({ preventScroll: true });
  }
}

/** The dock of the page comes after the navigation in the document, and stands above it. */
function lowestBar(): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[data-toast-above]')].at(-1);
}
