/** What a line may stand for, best first. More than this would be a list to read and not a choice. */
const MOST = 4;

const COUNTIES =
  'AB AG AR B BC BH BN BR BT BV BZ CJ CL CS CT CV DB DJ GJ GL GR HD HR IF IL IS MH MM MS NT OT PH SB SJ SM SV TL TM TR VL VN VS'.split(
    ' ',
  );
/** The band of the EU, a sticker or the edge of the plate, read as part of it. */
const LONGEST_EDGE = 3;
/** How many pieces a plate falls into at its gaps, with "RO" in front. */
const MOST_PIECES = 5;
/** The letter that looks like each digit, from 0 to 9. The empty ones look like none. */
const LETTER_LIKE = ['O', 'I', 'Z', '', '', 'S', 'G', '', 'B', ''];
const DIGIT = '[\\dOIZSGB]';
const LETTER = '[A-Z012568]';
const REGULAR = new RegExp(`^(${DIGIT}{2,3})(${LETTER}{3})$`);
const TEMPORARY = new RegExp(`^[0O]${DIGIT}{2,5}$`);
const STICKER = /^[OQDI01](?=\d{2}[A-Z]{3}$)/;
const LATIN: Readonly<Record<string, string>> = {
  ...{ А: 'A', В: 'B', Е: 'E', З: '3', И: 'N', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C' },
  ...{ Т: 'T', У: 'Y', Х: 'X', І: 'I', Ј: 'J', Ѕ: 'S', Д: 'A', Л: 'A' },
  ...{ Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P' },
  ...{ Τ: 'T', Υ: 'Y', Χ: 'X' },
};
const FOREIGN = /^(?=.*[A-Z])(?=.*\d.*\d)[A-Z\d]{4,10}$/;

/**
 * Finds the plates in what a phone has read. Romanian ones have a fixed form, so that signs which look alike can be told
 * apart by their place. A person confirms the plate in any case (ADR 0018).
 *
 * @param passes The lines of text of the same photo, looked at in several ways. What most of them agree on comes first.
 */
export function platesIn(passes: readonly (readonly string[])[]): string[] {
  const romanian = ranked(passes, (lines) =>
    textsOf(lines).flatMap((text) => romanianPlate(text) ?? []),
  );
  // Only then, because every sign on a wall looks like the plate of some country.
  return romanian.length > 0 ? romanian : ranked(passes, foreignPlates);
}

function ranked(
  passes: readonly (readonly string[])[],
  platesOf: (lines: readonly string[]) => readonly string[],
): string[] {
  const votes = new Map<string, number>();
  for (const lines of passes) {
    const plates = [...new Set(platesOf(lines))];
    // A part of a plate may have the form of a shorter one.
    const whole = plates.filter(
      (plate) => !plates.some((other) => other !== plate && other.includes(plate)),
    );
    for (const plate of whole) {
      votes.set(plate, (votes.get(plate) ?? 0) + 1);
    }
  }
  // The order stays for those with the same number of votes, and the first pass is the photo as it is.
  return [...votes]
    .sort(([, one], [, other]) => other - one)
    .map(([plate]) => plate)
    .slice(0, MOST);
}

/** Every line, and up to three that follow each other: some plates have two rows, and a sticker cuts a row in two. */
function textsOf(lines: readonly string[]): string[] {
  const together = lines.flatMap((_line, start) =>
    [2, 3].map((count) => lines.slice(start, start + count).join(' ')),
  );
  return [...lines, ...together].flatMap(piecesOf);
}

/** The text without its gaps, and each part of it, because there may be more on the line than a plate. */
function piecesOf(line: string): string[] {
  const known = inLatin(line)
    .split(/[^A-Z\d]+/)
    .filter((word) => word !== '');
  return known.flatMap((_word, start) =>
    Array.from({ length: Math.min(MOST_PIECES, known.length - start) }, (_piece, more) =>
      known.slice(start, start + more + 1).join(''),
    ).reverse(),
  );
}

function romanianPlate(text: string): string | undefined {
  for (let edge = 0; edge <= LONGEST_EDGE; edge++) {
    const plate = inRomanianForm(text.slice(edge));
    if (plate !== undefined) {
      return plate;
    }
  }
  return undefined;
}

function inRomanianForm(text: string): string | undefined {
  // Words are made of letters alone, and too many of them would pass for a plate.
  if (!/\d/.test(text)) {
    return undefined;
  }
  if (new RegExp(`^MA[I1]${DIGIT}{5}$`).test(text)) {
    return `MAI${toDigits(text.slice(3))}`;
  }
  for (const length of [2, 1]) {
    const county = toLetters(text.slice(0, length));
    const rest = text.slice(length);
    if (COUNTIES.includes(county)) {
      // Between the county and the number there may be a round sticker, which looks like one more sign.
      const number = afterCounty(county, rest) ?? afterCounty(county, rest.replace(STICKER, ''));
      if (number !== undefined) {
        return county + number;
      }
    }
  }
  return undefined;
}

/** Two digits and three letters, in Bucharest also three digits. Temporary plates have only digits, from 0 on. */
function afterCounty(county: string, text: string): string | undefined {
  const [, number, series] = REGULAR.exec(text) ?? [];
  if (number && (number.length === 2 || county === 'B') && /[A-Z]/.test(series)) {
    const written = toDigits(number);
    return Number(written) > 0 ? written + toLetters(series) : undefined;
  }
  return TEMPORARY.test(text) ? toDigits(text) : undefined;
}

function foreignPlates(lines: readonly string[]): string[] {
  return lines
    .map((line) => inLatin(line).replace(/[^A-Z\d]/g, ''))
    .filter((text) => FOREIGN.test(text));
}

function toDigits(text: string): string {
  return text.replace(/[A-Z]/g, (letter) => String(LETTER_LIKE.indexOf(letter)));
}

function toLetters(text: string): string {
  return text.replace(/\d/g, (digit) => LETTER_LIKE[Number(digit)]);
}

/** Both systems sometimes take a plate for Russian or Greek, or see an accent in the dirt. */
function inLatin(text: string): string {
  const plain = text.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
  return Array.from(plain, (sign) => LATIN[sign] ?? sign).join('');
}
