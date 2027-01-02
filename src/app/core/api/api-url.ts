import { HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { LANGUAGE_OF_LINK, LanguageCode } from '../i18n/language';

/** An id often comes from the address bar, so it is escaped before it becomes part of a path. */
export function apiUrl(path: string, id?: string): string {
  const item = id === undefined ? '' : `/${encodeURIComponent(id)}`;
  return environment.apiBaseUrl + path + item;
}

/**
 * A page of the website, in the language of this one. Inside an app it opens in the browser of the phone, which may speak
 * another.
 */
export function websiteUrl(path: string, language: LanguageCode): string {
  const address = new URL(path, new URL(environment.apiBaseUrl, location.origin));
  address.searchParams.set(LANGUAGE_OF_LINK, language);
  return address.href;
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
