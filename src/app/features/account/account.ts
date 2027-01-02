import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cloudUploadOutline, trashOutline } from 'ionicons/icons';
import { Attempt } from '../../core/api/attempt';
import { APP_LOCK } from '../../core/device/app-lock';
import { APP_NOTIFICATIONS } from '../../core/device/app-notifications';
import { OUTBOX, Outbox } from '../../core/device/outbox';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { ROLE_TEXTS } from '../../core/i18n/role-texts';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { Menu } from '../../core/layout/menu';
import { Viewport } from '../../core/layout/viewport';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Theme, THEME_CHOICES } from '../../core/theme/theme';
import { Uploads } from '../../shared/attachments/uploads';
import { NotedCalls } from '../../shared/due/noted-calls';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';
import { LegalLinks } from '../../shared/legal/legal-links';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { Segmented } from '../../shared/segmented/segmented';
import { OthersWaiting } from '../../shared/waiting/others-waiting';

/** The person who is signed in, and how the app looks on this device. */
@Component({
  selector: 'app-account',
  imports: [
    IonIcon,
    LanguageSwitch,
    LegalLinks,
    Notice,
    OthersWaiting,
    Page,
    RouterLink,
    Segmented,
  ],
  templateUrl: './account.html',
  styleUrl: './account.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Account {
  protected readonly session = inject(Session);
  protected readonly menu = inject(Menu);
  protected readonly theme = inject(Theme);
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly uploads = inject(Uploads);
  private readonly calls = inject(NotedCalls);
  private readonly overlays = inject(Overlays);
  protected readonly outbox = inject(OUTBOX);
  protected readonly wide = inject(Viewport).wide;

  protected readonly roleTexts = ROLE_TEXTS;
  protected readonly themes = computed(() =>
    THEME_CHOICES.map((value) => ({ value, text: this.t(`theme.${value}`) })),
  );
  protected readonly signingOut = new Attempt();
  protected readonly lock = inject(APP_LOCK);
  protected readonly notifications = inject(APP_NOTIFICATIONS);
  /** What was to be sent before leaving is still here, and why. */
  protected readonly notSent = signal<TextKey | undefined>(undefined);

  constructor() {
    addIcons({ cloudUploadOutline, trashOutline });
  }

  /** The box goes back if the finger was not recognised. */
  protected async turnLock(box: HTMLInputElement): Promise<void> {
    box.checked = (await this.lock?.turn(box.checked)) ?? false;
  }

  protected async turnNotifications(box: HTMLInputElement): Promise<void> {
    box.checked = (await this.notifications?.turn(box.checked)) ?? false;
  }

  protected async signOut(): Promise<void> {
    this.notSent.set(undefined);
    if (this.outbox !== null && !(await this.emptied(this.outbox))) {
      return;
    }
    const unsent = this.uploads.unsent().length;
    const leave =
      unsent === 0 ||
      (await this.overlays.confirm({
        title: this.t('account.unsentTitle'),
        text: this.t('account.unsentText', { files: this.texts.count('count.files', unsent) }),
        confirm: this.t('account.signOut'),
        cancel: this.t('unsaved.stay'),
        destructive: true,
      }));
    if (!leave) {
      return;
    }
    await this.signingOut.run(async () => {
      await this.calls.sendNow();
      await this.session.signOut();
    });
  }

  /** Signing out deletes what the phone keeps. Returns whether nothing is lost by that, or the person agrees. */
  private async emptied(outbox: Outbox): Promise<boolean> {
    const waiting = outbox.entries().length;
    if (waiting === 0) {
      return true;
    }
    const count = this.texts.count('count.unsent', waiting);
    const choice = await this.overlays.choose(this.t('outbox.signOutTitle', { count }), [
      { id: 'send', text: this.t('outbox.sendNow'), icon: 'cloud-upload-outline' },
      {
        id: 'leave',
        text: this.t('outbox.signOutLeave'),
        icon: 'trash-outline',
        destructive: true,
      },
    ]);
    if (choice !== 'send') {
      return choice === 'leave';
    }
    let sent = false as boolean;
    await this.signingOut.run(async () => {
      sent = await outbox.sendAll();
    });
    if (!sent && this.signingOut.problem() === undefined) {
      const left = outbox.entries();
      // None are left if the phone cannot read them, which is no reason to speak of photos.
      const isOnlyHeldUp = left.length > 0 && left.every(({ isHeldUp }) => isHeldUp);
      this.notSent.set(isOnlyHeldUp ? 'outbox.signOutHeldUp' : 'outbox.signOutFailed');
    }
    return sent;
  }
}
