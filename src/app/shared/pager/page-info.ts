/** What every list of the API returns next to its items. */
export interface PageInfo {
  readonly items: readonly unknown[];
  readonly page: number;
  readonly size: number;
  readonly totalItems: number;
  readonly totalPages: number;
}
