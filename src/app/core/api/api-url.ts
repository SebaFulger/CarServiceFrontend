import { HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';

/** An id often comes from the address bar, so it is escaped before it becomes part of a path. */
export function apiUrl(path: string, id?: string): string {
  const item = id === undefined ? '' : `/${encodeURIComponent(id)}`;
  return environment.apiBaseUrl + path + item;
}

/** A page of the website. Inside an app it opens in the browser of the phone. */
export function websiteUrl(path: string): string {
  return new URL(path, new URL(environment.apiBaseUrl, location.origin)).href;
}

/** Leaves out what is not set. `HttpParams` would send the text "undefined". */
export function queryParams(
  query: Record<string, string | number | boolean | undefined>,
): HttpParams {
  const set = Object.entries(query).filter(
    (entry): entry is [string, string | number | boolean] => entry[1] !== undefined,
  );
  return new HttpParams({ fromObject: Object.fromEntries(set) });
}
