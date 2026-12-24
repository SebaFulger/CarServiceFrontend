/**
 * Keeps an address only if it is a page of this app. The value comes from the address bar, and a crafted
 * link must not decide where someone lands after signing in.
 */
export function safeReturnUrl(candidate: string | null | undefined): string | undefined {
  if (!candidate?.startsWith('/')) {
    return undefined;
  }
  // The URL parser also sees through "//host", "/\host" and hidden tabs or line breaks.
  const url = parse(candidate);
  // Without its dots, "/x/..//host" begins with two slashes as well.
  if (url?.origin !== location.origin || url.pathname === '/' || url.pathname.startsWith('//')) {
    return undefined;
  }
  return url.pathname + url.search + url.hash;
}

function parse(candidate: string): URL | undefined {
  try {
    return new URL(candidate, location.origin);
  } catch {
    return undefined;
  }
}
