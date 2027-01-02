import { Injectable } from '@angular/core';
import { mediaQuery } from './media-query';

/**
 * For the few places where a phone and a desktop need different elements, such as a table or a list.
 * Everything else changes with a media query in CSS, at the same 60rem.
 */
@Injectable({ providedIn: 'root' })
export class Viewport {
  readonly wide = mediaQuery('(min-width: 60rem)');
}
