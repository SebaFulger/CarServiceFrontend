import { Location } from '@angular/common';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom, Observable } from 'rxjs';
import { toProblem } from '../api/problem';
import { Session } from './session';

/** What the link has changed, for the page where the person signs in next. */
export type Changed = 'account' | 'password' | 'email';

/**
 * The link from an email, or the one that a shop has sent a customer. Its token stands after "#", which
 * browsers never send (ADR 0012). It is
 * taken out of the address before the router reads it, so that it is in no history entry of ours, no error
 * report and no link. It lives only here, in memory, until it is used.
 */
@Injectable({ providedIn: 'root' })
export class EmailLink {
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private token?: string;
  private readonly condition = signal<'missing' | 'ready' | 'dead' | 'done'>('missing');
  private readonly links = signal(0);

  /**
   * - `missing`: the page was opened without its token, or loaded again.
   * - `dead`: the server does not accept it, and does not say why.
   * - `done`: it has worked, but someone is signed in here and stays so.
   */
  readonly state = this.condition.asReadonly();
  /** Changes with every link that is opened here, because what one of them said is not true of the next. */
  readonly count = this.links.asReadonly();

  constructor() {
    this.take();
    // Another link pasted into the same tab does not load the page again.
    const pasted = this.location.subscribe(() => {
      this.take();
    });
    inject(DestroyRef).onDestroy(() => {
      pasted.unsubscribe();
    });
  }

  /** A link that has opened the app on a phone. Its token was never in our address, only its page belongs there. */
  receive(token: string): void {
    this.token = token;
    this.links.update((count) => count + 1);
    this.condition.set('ready');
  }

  /** Call it when the page of a link opens. What became of an earlier link is of no interest there. */
  open(): void {
    this.condition.set(this.token === undefined ? 'missing' : 'ready');
  }

  /** Sends the token. Only after a click, because mail scanners open links by themselves. */
  async send<Answer>(request: (token: string) => Observable<Answer>): Promise<Answer> {
    try {
      return await firstValueFrom(request(this.token ?? ''));
    } catch (error) {
      if (toProblem(error).code === 'LINK_NOT_VALID') {
        this.forget('dead');
      }
      throw error;
    }
  }

  /** The link has worked, and it works only once. The next step is to sign in, if nobody is. */
  async finish(changed: Changed): Promise<void> {
    if (this.session.status() === 'authenticated') {
      // A new password ends the sessions of its owner, who may be signed in here. A new email shows at once.
      await this.session.reloadUser().catch(() => undefined);
    }
    if (this.session.status() === 'anonymous') {
      await this.router.navigate(['/sign-in'], { queryParams: { changed }, replaceUrl: true });
    }
    this.forget('done');
  }

  private take(): void {
    const [address, token] = this.location.path(true).split('#', 2);
    if (token) {
      this.location.replaceState(address, '', this.location.getState());
      this.receive(token);
    }
  }

  private forget(condition: 'dead' | 'done'): void {
    this.token = undefined;
    this.condition.set(condition);
  }
}
