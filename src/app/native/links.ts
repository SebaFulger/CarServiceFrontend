import { App } from '@capacitor/app';
import { inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { FIRST_PAGE } from '../core/layout/first-page';
import { EmailLink } from '../core/session/email-link';
import { builtIn } from './page';

/** The pages behind our emails. Their token stands after "#" (ADR 0012). */
const WITH_TOKEN = [
  '/accept-invitation',
  '/confirm-registration',
  '/confirm-email',
  '/reset-password',
];
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
/** Also what a notification leads to. */
const SHOWN = new RegExp(`^(?:${FIRST_PAGE}|/(?:vehicles|service-records|appointments)/${ID})$`);

/**
 * Links of our own site that open the app (ADR 0019). Any other app can hand over an address, so only these pages are
 * opened. A link for a customer is not among them: its page is made for a browser.
 */
@Injectable({ providedIn: 'root' })
export class Links {
  private readonly router = inject(Router);
  private readonly emailLink = inject(EmailLink);

  start(): void {
    // Capacitor keeps the address that has started the app until somebody listens.
    void App.addListener('appUrlOpen', ({ url }) => void this.open(url));
  }

  private async open(address: string): Promise<void> {
    const link = parse(address);
    if (link === undefined) {
      return;
    }
    const { origin, pathname, hash } = link;
    const token = hash.slice(1);
    if (origin !== builtIn('api-origin')) {
      return;
    }
    if (WITH_TOKEN.includes(pathname) && token !== '') {
      await this.arrive();
      this.emailLink.receive(token);
      await this.router.navigateByUrl(pathname);
    } else {
      await this.show(pathname);
    }
  }

  /** Opens the first page, or that of a vehicle, a job or an appointment, and nothing else that somebody may send. */
  async show(path: string): Promise<void> {
    if (SHOWN.test(path)) {
      await this.arrive();
      await this.router.navigateByUrl(path);
    }
  }

  private async arrive(): Promise<void> {
    if (!this.router.navigated) {
      // The first page would replace this one.
      const arrived = this.router.events.pipe(filter((event) => event instanceof NavigationEnd));
      await firstValueFrom(arrived);
    }
  }
}

function parse(address: string): URL | undefined {
  try {
    return new URL(address);
  } catch {
    return undefined;
  }
}
