/** Letters that do not come apart into a plain one and its accent. The server writes them like this too. */
const PLAIN: Readonly<Record<string, string>> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ł: 'l',
  ı: 'i',
};
/** What stands between two words, or between the digits of a phone number. */
const GAP = String.raw`[^\p{L}\p{Nd}]*`;
/** "+40 744 123 456", "0040744123456" and "40744123456" are "0744 123 456" to whoever wrote the number down. */
const COUNTRY_CODE = new RegExp(
  String.raw`(?<![\p{L}\p{Nd}])(?:(?:\+|00)${GAP}4${GAP}0${GAP}0?${GAP}(?=[0-9])` +
    String.raw`|40${GAP}(?=[0-9](?:${GAP}[0-9]){8}(?!${GAP}[0-9])))`,
  'gu',
);

/** Without case and accents, as `search_key` of the database does it. */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[ßæœøđłı]/g, (letter) => PLAIN[letter]);
}

/** A phone number as it is found: with a leading zero instead of the country code, and as it was written. */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return `${digits.replace(/^(?:00)?40(?=\d{9}$)/, '0')} ${digits}`;
}

/** Finds the same as the search of the server: every word has to be somewhere, whole or in part. */
export function finder(typed: string): (...texts: readonly string[]) => boolean {
  const words = typed
    .replace(COUNTRY_CODE, '0')
    .split(/[^\p{L}\p{Nd}]+/u)
    .filter((word) => word !== '')
    .map(searchKey);
  return (...texts) =>
    words.length > 0 && words.every((word) => texts.some((text) => text.includes(word)));
}
