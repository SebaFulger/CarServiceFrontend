import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  carOutline,
  clipboardOutline,
  peopleOutline,
  personCircleOutline,
  storefrontOutline,
} from 'ionicons/icons';
import { ROLE_TEXTS } from '../../i18n/role-texts';
import { Texts } from '../../i18n/texts';
import { Overlays } from '../../overlays/overlays';
import { Session } from '../../session/session';
import { Viewport } from '../viewport';

/** Everything around the pages of someone who is signed in. */
@Component({
  selector: 'app-shell',
  imports: [IonIcon, RouterLink, RouterLinkActive, RouterOutlet],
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
      carOutline,
      clipboardOutline,
      peopleOutline,
      personCircleOutline,
      storefrontOutline,
    });
    inject(Overlays).preload();

    effect(() => {
      const reason = this.session.endReason();
      if (reason !== undefined) {
        // Whoever was thrown out may want to return to this page. Whoever left by choice does not.
        const queryParams = reason === 'ended' ? { returnUrl: this.addressWithoutSearch() } : {};
        void this.router.navigate(['/sign-in'], { queryParams });
      }
    });
  }

  /** A search can contain a customer's name, and someone else may sign in next. */
  private addressWithoutSearch(): string {
    const address = this.router.createUrlTree([], {
      queryParams: { q: undefined, page: undefined },
      queryParamsHandling: 'merge',
    });
    return this.router.serializeUrl(address);
  }
}
