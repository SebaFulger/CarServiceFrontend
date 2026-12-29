import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeCircleOutline, ellipsisVerticalOutline, sendOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';
import { Attempt } from '../../core/api/attempt';
import { InvitationsApi } from '../../core/api/invitations-api';
import { listLoader } from '../../core/api/loader';
import { Invitation } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { ROLE_TEXTS } from '../../core/i18n/role-texts';
import { Texts } from '../../core/i18n/texts';
import { Viewport } from '../../core/layout/viewport';
import { Overlays } from '../../core/overlays/overlays';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Notice } from '../../shared/notice/notice';

/** Colleagues who have not accepted yet. Takes no room as long as there are none. */
@Component({
  selector: 'app-invitation-list',
  imports: [IonIcon, Notice, ProblemMessage],
  templateUrl: './invitation-list.html',
  styleUrl: './invitation-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvitationList {
  protected readonly wide = inject(Viewport).wide;
  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly invitationsApi = inject(InvitationsApi);
  private readonly overlays = inject(Overlays);

  protected readonly roleTexts = ROLE_TEXTS;
  protected readonly action = new Attempt();
  protected readonly invitations = listLoader(
    () => 'invitations',
    () => this.invitationsApi.list(),
  );
  protected readonly open = computed(() =>
    (this.invitations.data()?.items ?? []).map((invitation) => {
      const expired = new Date(invitation.expiresAt) <= new Date();
      const day = this.formats.dayOf(invitation.expiresAt);
      const state = this.t(expired ? 'invitations.expired' : 'invitations.until', { day });
      return { ...invitation, expired, state };
    }),
  );

  constructor() {
    addIcons({ closeCircleOutline, ellipsisVerticalOutline, sendOutline });
  }

  protected async openMenu(invitation: Invitation): Promise<void> {
    const choice = await this.overlays.choose(invitation.email, [
      { id: 'send', text: this.t('invitations.sendAgain'), icon: 'send-outline' },
      {
        id: 'withdraw',
        text: this.t('invitations.withdraw'),
        icon: 'close-circle-outline',
        destructive: true,
      },
    ]);
    if (choice === 'send') {
      await this.sendAgain(invitation);
    } else if (choice === 'withdraw') {
      await this.withdraw(invitation);
    }
  }

  protected async sendAgain({ email, role }: Invitation): Promise<void> {
    await this.run(async () => {
      await firstValueFrom(this.invitationsApi.invite({ email, role }));
      return this.t('invitations.sentAgain', { email });
    });
  }

  protected async withdraw({ id, email }: Invitation): Promise<void> {
    const confirmed = await this.overlays.confirm({
      title: this.t('invitations.withdrawTitle', { email }),
      text: this.t('invitations.withdrawText'),
      confirm: this.t('invitations.withdraw'),
      destructive: true,
    });
    if (confirmed) {
      await this.run(async () => {
        await firstValueFrom(this.invitationsApi.withdraw(id));
        return this.t('invitations.withdrawn', { email });
      });
    }
  }

  /** Does something with one invitation, which returns what there is to say about it. */
  private async run(change: () => Promise<string>): Promise<void> {
    await this.action.run(async (stillOpen) => {
      const message = await change().finally(() => {
        // Also after a failure: someone may have accepted it in the meantime.
        if (stillOpen()) {
          this.invitations.reload();
        }
      });
      await this.overlays.notify(message);
    });
  }
}
