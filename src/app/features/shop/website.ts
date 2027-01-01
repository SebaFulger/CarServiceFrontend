import { lineRule, toOptionalLine } from '../../shared/forms/validators';

const MAX_LENGTH = 200;

/** People write "www.atelier.ro", and the API wants an address that a link can use. */
export function toWebsite(typed: string): string | undefined {
  const line = toOptionalLine(typed);
  return line === undefined || /^https?:\/\//i.test(line)
    ? line?.replace(/^https?/i, (scheme) => scheme.toLowerCase())
    : `https://${line}`;
}

/** The length counts as it is sent. */
export const websiteRule = lineRule((line) => {
  const address = toWebsite(line) ?? '';
  if (!/^https?:\/\/[^\s/]+\.[^\s]+$/.test(address)) {
    return { INVALID_FORMAT: true };
  }
  return address.length > MAX_LENGTH ? { TOO_LONG: { limit: MAX_LENGTH } } : null;
});
