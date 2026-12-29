import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Texts } from '../../core/i18n/texts';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';
import { AdminClient } from './admin-client';
import { AdminSignIn } from './admin-sign-in';

/** The frame of the pages of a platform admin. Without a session there is only the way in, whatever the address. */
@Component({
  selector: 'app-admin-area',
  imports: [AdminSignIn, LanguageSwitch, RouterOutlet],
  providers: [AdminClient],
  template: `
    <header>
      <p class="mark">{{ t('admin.name') }}</p>
      <app-language-switch [short]="true" />
      @if (client.signedIn()) {
        <button class="button button-quiet" type="button" (click)="client.signOut()">
          {{ t('account.signOut') }}
        </button>
      }
    </header>
    <main>
      @if (client.signedIn()) {
        <router-outlet />
      } @else {
        <app-admin-sign-in />
      }
    </main>
  `,
  styleUrl: './admin-area.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminArea {
  protected readonly client = inject(AdminClient);
  protected readonly t = inject(Texts).t;
}
