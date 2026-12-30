import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { filter, firstValueFrom } from 'rxjs';
import { apiUrl } from '../core/api/api-url';
import { components } from '../core/api/schema';
import { PushQuestions } from '../core/device/push-questions';
import { pathOf } from '../core/layout/path-of';
import { Session } from '../core/session/session';
import { Links } from './links';
import { builtIn } from './page';
import { PhoneCopy } from './phone-copy';
import { Vault } from './vault';

type PushDevice = components['schemas']['PushDeviceRequest'];

/** Where a mechanic finds the jobs that others give them. */
const WORK_PAGE = '/service-records';
/** The same as in AndroidManifest.xml. */
const CHANNEL = 'work';

/**
 * Tells the server where a notification for this person goes: "you have a new job", and nothing else (ADR 0019). The
 * address belongs to the session on the server and ends with it, so nothing has to be taken back here.
 */
@Injectable({ providedIn: 'root' })
export class PhonePush {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly links = inject(Links);
  private readonly copy = inject(PhoneCopy);
  private readonly vault = inject(Vault);
  private readonly questions = inject(PushQuestions);
  /** The system may change it at any start. */
  private address?: string;
  private isKnown = true;

  /** Call it once, where effects can be made. */
  start(): void {
    // Without the settings of Firebase, Android ends the whole app when it registers.
    if (!builtIn('push').split(' ').includes(Capacitor.getPlatform())) {
      return;
    }
    void PushNotifications.addListener('registration', ({ value }) => {
      this.address = value;
      this.isKnown = false;
      void this.tell();
    });
    void PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
      const { path } = notification.data as { readonly path?: string };
      void this.links.show(path ?? '');
    });
    // The person comes twice at a start: as the phone remembers them, and then from the server.
    const userId = computed(() => this.session.user()?.id);
    effect(() => {
      if (userId() !== undefined) {
        untracked(() => void this.registerIfAllowed());
      }
    });
    effect(() => {
      if (this.copy.asOf() === undefined) {
        void this.tell();
      }
    });
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event) => {
        if (pathOf(event.urlAfterRedirects) === WORK_PAGE) {
          void this.ask();
        }
      });
  }

  private async registerIfAllowed(): Promise<void> {
    const { receive } = await PushNotifications.checkPermissions();
    if (receive === 'granted') {
      await this.register();
    }
  }

  /** Once, when it makes sense. A no is final until the person changes it in the settings of the phone. */
  private async ask(): Promise<void> {
    const user = this.session.user();
    if (user?.role !== 'MECHANIC' || (await this.vault.read(`push.${user.id}`)) !== null) {
      return;
    }
    await this.vault.write(`push.${user.id}`, 'asked');
    const { receive } = await PushNotifications.checkPermissions();
    if (receive === 'granted' || receive === 'denied' || !(await this.questions.offer())) {
      return;
    }
    if ((await PushNotifications.requestPermissions()).receive === 'granted') {
      await this.register();
    }
  }

  private async register(): Promise<void> {
    if (Capacitor.getPlatform() === 'android') {
      await PushNotifications.createChannel({
        id: CHANNEL,
        name: this.questions.channel(),
        importance: 4,
      });
    }
    await PushNotifications.register();
  }

  /** Without a signal it is told when there is one again. */
  private async tell(): Promise<void> {
    if (this.address === undefined || this.isKnown || this.session.user() === undefined) {
      return;
    }
    const body: PushDevice = {
      platform: Capacitor.getPlatform() === 'ios' ? 'IOS' : 'ANDROID',
      token: this.address,
    };
    this.isKnown = true;
    try {
      await firstValueFrom(this.http.put<void>(apiUrl('/users/me/push-device'), body));
    } catch {
      this.isKnown = false;
    }
  }
}
