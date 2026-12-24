import { inject, Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { catchError, EMPTY, Observable } from 'rxjs';
import { Session } from '../session/session';

/** Fetches the other pages ahead of time for people at work, who may lose the signal in the workshop. */
@Injectable({ providedIn: 'root' })
export class PreloadWhenSignedIn implements PreloadingStrategy {
  private readonly session = inject(Session);

  preload(_route: Route, load: () => Observable<unknown>): Observable<unknown> {
    // An error would end the preloading for good. The router fetches the page again when it is opened.
    return this.session.status() === 'authenticated' ? load().pipe(catchError(() => EMPTY)) : EMPTY;
  }
}
