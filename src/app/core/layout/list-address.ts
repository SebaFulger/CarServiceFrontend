import { inject, Injectable } from '@angular/core';
import { Params, Router } from '@angular/router';

/**
 * The filters, the order and the page of a list are part of the address, so that they can be returned to,
 * bookmarked and sent. What was searched for is not, see `ListSearches`.
 */
@Injectable({ providedIn: 'root' })
export class ListAddress {
  private readonly router = inject(Router);

  /** Changes a filter or the order, or nothing after a new search. The result is read from its first page. */
  show(change: Params): void {
    // Every change would otherwise be a step of the back button.
    this.go({ page: undefined, ...change }, true);
  }

  /** The index starts at 0, as in the API. The address starts at 1, as people count. */
  turnTo(index: number, options?: { readonly replaceUrl: boolean }): void {
    this.go({ page: index === 0 ? undefined : index + 1 }, options?.replaceUrl ?? false);
  }

  private go(queryParams: Params, replaceUrl: boolean): void {
    void this.router.navigate([], { queryParams, queryParamsHandling: 'merge', replaceUrl });
  }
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
