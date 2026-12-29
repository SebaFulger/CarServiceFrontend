import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  albumsOutline,
  carOutline,
  clipboardOutline,
  peopleOutline,
  personCircleOutline,
  personOutline,
  storefrontOutline,
  timeOutline,
} from 'ionicons/icons';
import { ROLE_TEXTS } from '../../i18n/role-texts';
import { Texts } from '../../i18n/texts';
import { Overlays } from '../../overlays/overlays';
import { withoutSearch } from '../../session/return-url';
import { Session } from '../../session/session';
import { UnsentFiles } from '../../../shared/attachments/unsent-files';
import { SearchEverything } from '../../../shared/search-everything/search-everything';
import { Viewport } from '../viewport';

/** Everything around the pages of someone who is signed in. */
@Component({
  selector: 'app-shell',
  imports: [IonIcon, RouterLink, RouterLinkActive, RouterOutlet, SearchEverything, UnsentFiles],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  protected readonly wide = inject(Viewport).wide;
  private readonly router = inject(Router);

  protected readonly role = computed(() => {
    const user = this.session.user();
    return user && this.t(ROLE_TEXTS[user.role]);
  });

  constructor() {
    addIcons({
      albumsOutline,
      carOutline,
      clipboardOutline,
      peopleOutline,
      personCircleOutline,
      personOutline,
      storefrontOutline,
      timeOutline,
    });
    inject(Overlays).preload();

    effect(() => {
      const reason = this.session.endReason();
      if (reason !== undefined) {
        // Whoever was thrown out may want to return to this page. Whoever left by choice does not.
        const queryParams =
          reason === 'ended' ? { returnUrl: withoutSearch(this.router, this.router.url) } : {};
        void this.router.navigate(['/sign-in'], { queryParams });
      }
    });
  }
}
