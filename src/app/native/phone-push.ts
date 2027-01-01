import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { filter, firstValueFrom } from 'rxjs';
import { apiUrl } from '../core/api/api-url';
import { components } from '../core/api/schema';
import { AppNotifications } from '../core/device/app-notifications';
import { PushQuestions } from '../core/device/push-questions';
import { pathOf } from '../core/layout/path-of';
import { Session } from '../core/session/session';
import { front } from './front';
import { Links } from './links';
import { builtIn } from './page';
import { PhoneCopy } from './phone-copy';
import { PhoneSystem } from './phone-system';
import { Vault } from './vault';

type PushDevice = components['schemas']['PushDeviceRequest'];

const ADDRESS = '/users/me/push-device';
/** Where a mechanic finds the jobs that others give them. */
const WORK_PAGE = '/service-records';
/** The same as in AndroidManifest.xml. */
const CHANNEL = 'work';

/** Without the settings of Firebase, Android ends the whole app when it registers. */
export function canNotify(): boolean {
  return builtIn('push').split(' ').includes(Capacitor.getPlatform());
}

/**
 * Tells a person that there is something for them, and not what (ADR 0019). Apple and Google hear of this phone only after
 * a yes to our own question, whatever the system allows by itself. The address belongs to the session on the server and
 * ends with it.
 */
@Injectable({ providedIn: 'root' })
export class PhonePush implements AppNotifications {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly links = inject(Links);
  private readonly copy = inject(PhoneCopy);
  private readonly vault = inject(Vault);
  private readonly questions = inject(PushQuestions);

  /** `ending`: they are off, and the server has yet to hear of it. */
  private readonly wish = signal<'on' | 'off' | 'ending' | null>(null);
  private readonly allowed = signal(false);
  private readonly blocked = signal(false);
  private readonly heard = signal(0);
  /** How often the copy had been confirmed when the last one came. */
  private readonly confirmedBefore = signal<number | undefined>(undefined);
  /** The system may change it at any start. */
  private address?: string;
  private isKnown = true;
  private isAsking = false;
  /** One after the other, so that a quick yes and no end as a no. */
  private steps: Promise<unknown> = Promise.resolve();

  readonly on = computed(() => this.wish() === 'on' && this.allowed());
  readonly refused = this.blocked.asReadonly();
  readonly news = this.heard.asReadonly();
  readonly copyMayBeBehind = computed(() => this.copy.confirmations() === this.confirmedBefore());

  /** Call it once, where effects can be made. */
  start(): void {
    if (!canNotify()) {
      return;
    }
    void PushNotifications.addListener('registration', ({ value }) => {
      this.address = value;
      this.isKnown = false;
      void this.next(() => this.tell());
    });
    void PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
      const { path = '' } = notification.data as { readonly path?: string };
      this.freshenCopy();
      if (pathOf(this.router.url) === path) {
        // The router stays where it is, and the page with it.
        this.heard.update((count) => count + 1);
      } else {
        void this.links.show(path);
      }
    });
    void PushNotifications.addListener('pushNotificationReceived', () => {
      this.freshenCopy();
      this.heard.update((count) => count + 1);
    });
    // The person comes twice at a start: as the phone remembers them, and then from the server.
    const userId = computed(() => this.session.user()?.id);
    effect(() => {
      const id = userId();
      if (id !== undefined) {
        untracked(() => void this.next(() => this.resume(id)));
      }
    });
    effect(() => {
      if (this.session.status() === 'anonymous') {
        untracked(() => void this.next(() => this.leave()));
      }
    });
    effect(() => {
      if (this.copy.asOf() === undefined) {
        untracked(() => void this.next(() => this.tell()));
      }
    });
    front.subscribe((here) => {
      const id = untracked(userId);
      if (here && id !== undefined) {
        // Maybe from the settings of the phone.
        void this.next(() => this.resume(id));
      }
    });
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event) => {
        if (pathOf(event.urlAfterRedirects) === WORK_PAGE) {
          void this.next(() => this.ask());
        }
      });
  }

  turn(on: boolean): Promise<boolean> {
    return this.next(() => this.change(on));
  }

  openSettings(): void {
    void PhoneSystem.openNotificationSettings();
  }

  /** Whoever goes to the cellar now must not find there what stood in the calendar before. */
  private freshenCopy(): void {
    this.confirmedBefore.set(this.copy.confirmations());
    const user = this.session.user();
    if (user !== undefined) {
      void this.copy.refresh(user, this.session.sitting);
    }
  }

  private next<Result>(step: () => Promise<Result>): Promise<Result> {
    const result = this.steps.then(step);
    this.steps = result.catch(() => undefined);
    return result;
  }

  private async resume(userId: string): Promise<void> {
    this.wish.set(await this.vault.read(`push.${userId}`));
    await this.look();
    if (this.on() && this.address === undefined) {
      await this.register();
    }
    await this.tell();
  }

  /** Once, when it makes sense. After that, the switch in the account is the place for it. */
  private async ask(): Promise<void> {
    const user = this.session.user();
    if (user?.role !== 'MECHANIC' || this.isAsking) {
      return;
    }
    const wish = await this.vault.read(`push.${user.id}`);
    await this.look();
    if (wish !== null || this.refused()) {
      return;
    }
    this.isAsking = true;
    // Not awaited here: the person may take their time, and everything else has to go on.
    void this.questions
      .offer()
      .then((yes) => (this.session.user()?.id === user.id ? this.turn(yes) : undefined))
      .finally(() => {
        this.isAsking = false;
      });
  }

  private async change(on: boolean): Promise<boolean> {
    const user = this.session.user();
    if (user === undefined) {
      return false;
    }
    const before = this.wish();
    // Whoever has never said yes has nothing on the server to end.
    const wish = on ? 'on' : before === null || before === 'off' ? 'off' : 'ending';
    await this.vault.write(`push.${user.id}`, wish);
    this.wish.set(wish);
    if (!on) {
      await this.hush();
      await this.tell();
      return false;
    }
    if ((await PushNotifications.checkPermissions()).receive.startsWith('prompt')) {
      await PushNotifications.requestPermissions();
    }
    await this.look();
    if (this.on()) {
      await this.register();
    }
    return this.on();
  }

  private async look(): Promise<void> {
    const { receive } = await PushNotifications.checkPermissions();
    const { shown } = await PhoneSystem.areMessagesShown({ channel: CHANNEL });
    this.allowed.set(receive === 'granted' && shown);
    this.blocked.set(receive === 'denied' || (receive === 'granted' && !shown));
  }

  private async register(): Promise<void> {
    await this.vault.write('receiving', 'yes');
    await PhoneSystem.letMessagesIn({ on: true });
    if (Capacitor.getPlatform() === 'android') {
      await PushNotifications.createChannel({
        id: CHANNEL,
        name: this.questions.channel(),
        importance: 4,
      });
    }
    await PushNotifications.register();
  }

  /** Nobody is signed in. A server that has not heard of it yet may still send something. */
  private async leave(): Promise<void> {
    this.wish.set(null);
    this.confirmedBefore.set(undefined);
    await this.hush();
  }

  /** From now on this phone shows nothing, also without a signal. */
  private async hush(): Promise<void> {
    this.address = undefined;
    this.isKnown = true;
    if ((await this.vault.read('receiving')) === null) {
      return;
    }
    await PhoneSystem.letMessagesIn({ on: false });
    await PushNotifications.unregister();
    await PushNotifications.removeAllDeliveredNotifications();
    await this.vault.remove('receiving');
  }

  /** Without a signal the server is told when there is one again. */
  private async tell(): Promise<void> {
    const user = this.session.user();
    if (user === undefined) {
      return;
    }
    try {
      if (this.wish() === 'ending') {
        await firstValueFrom(this.http.delete<void>(apiUrl(ADDRESS)));
        await this.vault.write(`push.${user.id}`, 'off');
        this.wish.set('off');
      } else if (this.on() && this.address !== undefined && !this.isKnown) {
        const body: PushDevice = {
          platform: Capacitor.getPlatform() === 'ios' ? 'IOS' : 'ANDROID',
          token: this.address,
        };
        await firstValueFrom(this.http.put<void>(apiUrl(ADDRESS), body));
        this.isKnown = true;
      }
    } catch {
      // It is tried again when the server has answered something, and at the next start.
    }
  }
}
