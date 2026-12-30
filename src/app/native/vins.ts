const LENGTH = 17;
/** Codes on a registration certificate stand right before what they mean, as "E" does for the VIN. */
const LONGEST_EDGE = 2;
const FEWEST_DIGITS = 3;
/** Some stickers leave gaps between the three parts of a VIN. */
const MOST_PIECES = 4;
const MOST = 4;

/**
 * Finds the VINs in what a phone has read. I, O and Q are never part of one, so they were a 1 and a 0. The form checks the
 * VIN like one that was typed, and a person confirms it (ADR 0018).
 *
 * @param passes The lines of text of the same photo, looked at in several ways.
 */
export function vinsIn(passes: readonly (readonly string[])[]): string[] {
  const votes = new Map<string, number>();
  for (const lines of passes) {
    for (const vin of new Set(lines.flatMap(vinsOf))) {
      votes.set(vin, (votes.get(vin) ?? 0) + 1);
    }
  }
  return [...votes]
    .sort(([, one], [, other]) => other - one)
    .map(([vin]) => vin)
    .slice(0, MOST);
}

function vinsOf(line: string): string[] {
  const words = line
    .toUpperCase()
    .split(/[^A-Z\d]+/)
    .filter((word) => word !== '');
  return words.flatMap((_word, start) => {
    const found = Array.from({ length: MOST_PIECES }, (_piece, more) =>
      vinOf(words.slice(start, start + more + 1).join('')),
    ).find((vin) => vin !== undefined);
    return found ?? [];
  });
}

function vinOf(text: string): string | undefined {
  const edge = text.length - LENGTH;
  const own = text.slice(Math.max(0, edge));
  // A long word is no VIN, although its letters could pass for one.
  if (edge < 0 || edge > LONGEST_EDGE || own.replace(/\D/g, '').length < FEWEST_DIGITS) {
    return undefined;
  }
  return own.replaceAll('I', '1').replace(/[OQ]/g, '0');
}
