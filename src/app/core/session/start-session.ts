import { Location } from '@angular/common';
import { inject } from '@angular/core';
import { Session } from './session';

/**
 * The pages behind the links that customers get (ADR 0012 and 0024), and those of a platform admin (ADR 0009). They are
 * the same for everyone who opens them, also in the browser of a shop.
 */
const APART = ['/s', '/m', '/admin'];

/** Picks up the session of an earlier visit, except on pages that must not renew, end or show anyone's session. */
export function startSession(): void {
  const session = inject(Session);
  const [path] = inject(Location).path().split('?', 1);
  if (APART.some((page) => path === page || path.startsWith(`${page}/`))) {
    session.stayOut();
  } else {
    void session.restore();
  }
}
