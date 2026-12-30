import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Attempt } from '../../core/api/attempt';
import { APP_LOCK } from '../../core/device/app-lock';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { ROLE_TEXTS } from '../../core/i18n/role-texts';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { Overlays } from '../../core/overlays/overlays';
import { Session } from '../../core/session/session';
import { Theme, THEME_CHOICES } from '../../core/theme/theme';
import { Uploads } from '../../shared/attachments/uploads';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';
import { Notice } from '../../shared/notice/notice';
import { Page } from '../../shared/page/page';
import { Segmented } from '../../shared/segmented/segmented';

/** The person who is signed in, and how the app looks on this device. */
@Component({
  selector: 'app-account',
  imports: [LanguageSwitch, Notice, Page, RouterLink, Segmented],
  templateUrl: './account.html',
  styleUrl: './account.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Account {
  protected readonly session = inject(Session);
  protected readonly theme = inject(Theme);
  protected readonly problemTexts = inject(ProblemTexts);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  private readonly uploads = inject(Uploads);
  private readonly overlays = inject(Overlays);
  protected readonly wide = inject(Viewport).wide;

  protected readonly roleTexts = ROLE_TEXTS;
  protected readonly themes = computed(() =>
    THEME_CHOICES.map((value) => ({ value, text: this.t(`theme.${value}`) })),
  );
  protected readonly signingOut = new Attempt();
  protected readonly lock = inject(APP_LOCK);

  /** The box goes back if the finger was not recognised. */
  protected async turnLock(box: HTMLInputElement): Promise<void> {
    box.checked = (await this.lock?.turn(box.checked)) ?? false;
  }

  protected async signOut(): Promise<void> {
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
    await this.signingOut.run(() => this.session.signOut());
  }
}
