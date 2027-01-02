import { inject, Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { catchError, EMPTY, Observable } from 'rxjs';
import { Session } from '../session/session';

/** In the data of a route: nobody in a shop ever opens it, so it is not fetched ahead. */
export const ON_DEMAND = 'onDemand';

/** Fetches the other pages ahead of time for people at work, who may lose the signal in the workshop. */
@Injectable({ providedIn: 'root' })
export class PreloadWhenSignedIn implements PreloadingStrategy {
  private readonly session = inject(Session);

  preload({ data }: Route, load: () => Observable<unknown>): Observable<unknown> {
    // An error would end the preloading for good. The router fetches the page again when it is opened.
    const wanted = this.session.status() === 'authenticated' && data?.[ON_DEMAND] !== true;
    return wanted ? load().pipe(catchError(() => EMPTY)) : EMPTY;
  }
}
