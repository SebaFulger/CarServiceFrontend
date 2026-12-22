import { afterNextRender, inject, Injectable, Injector } from '@angular/core';
import { downloadProblem } from '../api/problem';
import { ProblemTexts } from '../i18n/problem-texts';
import { Texts } from '../i18n/texts';
import { Viewport } from '../layout/viewport';

export interface Question {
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

const TOAST_MS = 5000;

/** Dialogs, menus and short messages. Ionic is loaded on first use, or ahead of it by `preload`. */
@Injectable({ providedIn: 'root' })
export class Overlays {
  private readonly injector = inject(Injector);
  private readonly t = inject(Texts).t;
  private readonly problemTexts = inject(ProblemTexts);
  private readonly wide = inject(Viewport).wide;
  private ionic?: Promise<typeof import('./ionic-overlays')>;
  private toast?: HTMLIonToastElement;

  /** A phone that loses its signal later can still ask and tell. */
  preload(): void {
    this.load().catch(() => undefined);
  }

  /** Resolves to true only if the user confirms. Escape and a tap outside mean no. */
  async confirm({ title, text, confirm, cancel, destructive }: Question): Promise<boolean> {
    let ionic;
    try {
      ionic = await this.load();
    } catch {
      // The question must be asked even if our own dialog could not be downloaded.
      return window.confirm(`${title}\n\n${text}`);
    }
    const alert = await this.injector.get(ionic.AlertController).create({
      cssClass: 'dialog',
      header: title,
      message: text,
      buttons: [
        { text: cancel ?? this.t('action.cancel'), role: 'cancel' },
        { text: confirm, role: destructive ? 'destructive' : 'confirm' },
      ],
    });
    await alert.present();
    alert.querySelector<HTMLElement>('.alert-button-role-cancel')?.focus();
    const { role } = await alert.onDidDismiss();
    return role === 'confirm' || role === 'destructive';
  }

  /** A sheet at the bottom of the screen, where the thumb is. */
  async choose<Id extends string>(
    title: string,
    items: readonly MenuItem<Id>[],
  ): Promise<Id | undefined> {
    let ionic;
    try {
      ionic = await this.load();
    } catch {
      window.alert(this.problemTexts.describe(downloadProblem()));
      return undefined;
    }
    const sheet = await this.injector.get(ionic.ActionSheetController).create({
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
    });
    await sheet.present();
    const { data } = await sheet.onDidDismiss<Id>();
    return data;
  }

  /** Says briefly that something has happened. Never the only place for something important. */
  async notify(message: string): Promise<void> {
    let ionic;
    try {
      ionic = await this.load();
    } catch {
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
    this.toast = await this.injector.get(ionic.ToastController).create({
      message,
      duration: TOAST_MS,
      position: 'bottom',
      positionAnchor: this.wide() ? undefined : lowestBar(),
      swipeGesture: 'vertical',
    });
    await this.toast.present();
  }

  private load(): Promise<typeof import('./ionic-overlays')> {
    this.ionic ??= import('./ionic-overlays').catch((error: unknown) => {
      this.ionic = undefined;
      throw error;
    });
    return this.ionic;
  }
}

/** The dock of the page comes after the navigation in the document, and stands above it. */
function lowestBar(): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[data-toast-above]')].at(-1);
}
