import { inject, Injectable, untracked } from '@angular/core';
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  Params,
  Router,
} from '@angular/router';
import { filter, take } from 'rxjs';
import { pathOf } from './path-of';

/**
 * The filters, the order and the page of a list are part of the address, so that they can be returned to,
 * bookmarked and sent. What was searched for is not, see `ListSearches`.
 */
@Injectable({ providedIn: 'root' })
export class ListAddress {
  private readonly router = inject(Router);

  /** Changes a filter or the order. The result is read from its first page. */
  show(change: Params): void {
    // Every change would otherwise be a step of the back button.
    this.go({ page: undefined, ...change }, true);
  }

  /** The index starts at 0, as in the API. The address starts at 1, as people count. */
  turnTo(index: number): void {
    this.go({ page: addressOf(index) }, false);
  }

  /** There is a new search, and its result is read from the first page. */
  startOver(): void {
    this.follow({ page: undefined });
  }

  /** The page in the address does not exist, or not any more. */
  correctTo(index: number): void {
    this.follow({ page: addressOf(index) });
  }

  /**
   * Nobody has tapped for these changes, so they never hold back someone who has: the script of the next page may
   * take a while, and a navigation in between would cancel theirs. They come later if that page does not open.
   */
  private follow(queryParams: Params): void {
    if (!this.isLeaving()) {
      this.go(queryParams, true);
      return;
    }
    this.router.events
      .pipe(
        filter(
          (event) =>
            event instanceof NavigationEnd ||
            event instanceof NavigationError ||
            (event instanceof NavigationCancel && !goesOn(event)),
        ),
        take(1),
      )
      .subscribe((event) => {
        if (!(event instanceof NavigationEnd)) {
          this.go(queryParams, true);
        }
      });
  }

  private isLeaving(): boolean {
    // A list may ask from an effect, which is about its own page and not about navigations.
    const next = untracked(this.router.currentNavigation);
    return (
      next !== null &&
      pathOf(this.router.serializeUrl(next.extractedUrl)) !== pathOf(this.router.url)
    );
  }

  private go(queryParams: Params, replaceUrl: boolean): void {
    void this.router.navigate([], { queryParams, queryParamsHandling: 'merge', replaceUrl });
  }
}

/** Another navigation has taken the place of this one. */
function goesOn({ code }: NavigationCancel): boolean {
  return (
    code === NavigationCancellationCode.SupersededByNewNavigation ||
    code === NavigationCancellationCode.Redirect
  );
}

function addressOf(index: number): number | undefined {
  return index === 0 ? undefined : index + 1;
}

/** How many entries of a list are shown at once. */
export const PAGE_SIZE = 20;

/** The API refuses a higher one. */
const LAST_PAGE_INDEX = 10_000;

/** Reads the page from the address, which anyone may have edited. */
export function pageIndex(page: string | undefined): number {
  const index = Number.parseInt(page ?? '', 10) - 1;
  return Math.min(Math.max(index || 0, 0), LAST_PAGE_INDEX);
}
