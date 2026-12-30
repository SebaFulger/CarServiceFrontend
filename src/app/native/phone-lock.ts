import { BiometricAuth, BiometryErrorType } from '@aparajita/capacitor-biometric-auth';
import { inject, Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { AppLock } from '../core/device/app-lock';
import { LockQuestions } from '../core/device/lock-questions';
import { Texts } from '../core/i18n/texts';
import { Session } from '../core/session/session';
import { AppWindow } from './app-window';
import { front } from './front';
import { PhoneSession } from './phone-session';
import { Vault } from './vault';

const LONG_AWAY_MS = 5 * 60_000;

/** The person has closed the question, or the system has. That is no mistake to talk about. */
const CLOSED: readonly BiometryErrorType[] = [
  BiometryErrorType.userCancel,
  BiometryErrorType.appCancel,
  BiometryErrorType.systemCancel,
  BiometryErrorType.notInteractive,
];

/**
 * - `open`: the page is there to be used.
 * - `covered`: the app is in the background. The page must not flash up when it comes back.
 * - `locked`: whoever holds the phone has to show who they are.
 */
type State = 'open' | 'covered' | 'locked';

/**
 * A door for people nearby, not a safe: the answer to a finger is a yes or no inside the app (ADR 0016). It belongs to
 * the person who is signed in, and is off until they want it.
 */
@Injectable({ providedIn: 'root' })
export class PhoneLock implements AppLock {
  private readonly vault = inject(Vault);
  private readonly phoneSession = inject(PhoneSession);
  private readonly session = inject(Session);
  private readonly questions = inject(LockQuestions);
  private readonly router = inject(Router);
  private readonly t = inject(Texts).t;

  private readonly wanted = signal(false);
  private readonly secure = signal(false);
  private readonly condition = signal<State>('open');
  private readonly refused = signal(false);
  private readonly question = signal(false);
  private leftAt = 0;

  readonly hidesScreen = Capacitor.getPlatform() === 'android';
  readonly on = this.wanted.asReadonly();
  readonly possible = this.secure.asReadonly();
  readonly state = this.condition.asReadonly();
  /** The last answer was a no. */
  readonly failed = this.refused.asReadonly();
  /** The question of the system is open. */
  readonly asking = this.question.asReadonly();

  /** Call it before the first page is drawn. */
  async start(): Promise<void> {
    const kept = await this.vault.read('session').catch(() => null);
    if (kept !== null) {
      // If nobody can say whether there is a lock, there is one.
      await this.use((await this.vault.read(`lock.${kept.userId}`).catch(() => 'on')) === 'on');
    }
    this.turnTo(this.wanted() ? 'locked' : 'open');
    front.subscribe((here) => {
      if (here) {
        this.comeBack();
      } else {
        this.goAway();
      }
    });
    this.phoneSession.signedIn.subscribe((userId) => void this.welcome(userId));
    void this.lookAtPhone();
  }

  async turn(on: boolean): Promise<boolean> {
    const userId = this.session.user()?.id;
    if (userId !== undefined && on !== this.wanted() && (await this.recognise())) {
      await this.vault.write(`lock.${userId}`, on ? 'on' : 'off');
      await this.use(on);
    }
    return this.wanted();
  }

  async unlock(): Promise<void> {
    if (this.condition() === 'locked' && !this.question() && (await this.recognise())) {
      this.turnTo('open');
    }
  }

  /** The other way in, for someone whose finger is not recognised any more. */
  async usePassword(): Promise<void> {
    await this.phoneSession.askForPassword();
    this.session.end();
    this.leave();
  }

  /** Nobody is signed in, so there is nothing to hide. */
  leave(): void {
    this.refused.set(false);
    this.turnTo('open');
    void this.use(false);
  }

  private async welcome(userId: string): Promise<void> {
    // Going to the first page would close the question. That may be over before the phone has answered.
    const arrived = firstValueFrom(
      this.router.events.pipe(filter((event) => event instanceof NavigationEnd)),
    );
    const before = await this.vault.read(`lock.${userId}`);
    await this.use(before === 'on');
    await this.lookAtPhone();
    if (before !== null || !this.secure()) {
      return;
    }
    await arrived;
    const wanted = await this.questions.offer();
    if (!wanted || !(await this.turn(true))) {
      await this.vault.write(`lock.${userId}`, 'off');
    }
  }

  private goAway(): void {
    this.leftAt = Date.now();
    if (this.wanted() && this.condition() === 'open') {
      this.turnTo('covered');
    }
  }

  private comeBack(): void {
    void this.lookAtPhone();
    if (this.condition() !== 'covered') {
      // The window has closed by itself while the app was away.
      this.turnTo(this.condition());
      return;
    }
    const away = Date.now() - this.leftAt;
    // A clock that was moved back must not hold the door open.
    this.turnTo(away >= 0 && away < LONG_AWAY_MS ? 'open' : 'locked');
  }

  private turnTo(state: State): void {
    this.condition.set(state);
    void AppWindow.setOpen({ open: state === 'open' });
  }

  private async recognise(): Promise<boolean> {
    this.question.set(true);
    this.refused.set(false);
    try {
      await BiometricAuth.authenticate({
        reason: this.questions.reason(),
        androidTitle: this.questions.reason(),
        cancelTitle: this.t('action.cancel'),
        allowDeviceCredential: true,
      });
      return true;
    } catch (error) {
      // Not by its class: that differs when Capacitor is there twice.
      const { code } = error as { readonly code?: BiometryErrorType };
      this.refused.set(code === undefined || !CLOSED.includes(code));
      return false;
    } finally {
      this.question.set(false);
    }
  }

  private async use(on: boolean): Promise<void> {
    this.wanted.set(on);
    await AppWindow.setSecret({ secret: on });
  }

  private async lookAtPhone(): Promise<void> {
    this.secure.set((await BiometricAuth.checkBiometry()).deviceIsSecure);
  }
}
