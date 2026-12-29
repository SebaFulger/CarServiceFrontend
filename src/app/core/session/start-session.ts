import { Location } from '@angular/common';
import { inject } from '@angular/core';
import { Session } from './session';

/** The page behind a share link (ADR 0012). The API writes this path into the links. */
const SHARED_REPORT = '/s';

/**
 * Picks up the session of an earlier visit, except on the page for customers. That one is the same for
 * everyone who opens it, also in the browser of a shop: it must not renew, end or show anyone's session.
 */
export function startSession(): void {
  const session = inject(Session);
  const [path] = inject(Location).path().split('?', 1);
  if (path === SHARED_REPORT) {
    session.stayOut();
  } else {
    void session.restore();
  }
}
