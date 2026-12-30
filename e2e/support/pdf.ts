import { inflateSync } from 'node:zlib';

export const isPdf = (content: Buffer): boolean => content.subarray(0, 5).toString() === '%PDF-';

/**
 * What is written in one of our PDFs, for looking up names in it. A PDF has the numbers of the letters, and a table for
 * each font. Which font a line uses is not looked up: each line is read with every table, so among the right text there is
 * nonsense. Lines are broken anywhere, so compare without spaces.
 */
export function textOfPdf(pdf: Buffer): string {
  const streams = [...streamsOf(pdf)];
  const tables = streams.filter((stream) => stream.includes('begincmap')).map(lettersOf);
  const pages = streams.filter((stream) => /\bBT\b/.test(stream) && /\bT[jJ]\b/.test(stream));
  if (tables.length === 0 || pages.length === 0) {
    throw new Error('There is no text in this PDF, or it is made in another way than ours');
  }
  return pages
    .flatMap((page) =>
      tables.map((table) => [...numbersIn(page)].map((n) => table.get(n)).join('')),
    )
    .join('\n');
}

function* streamsOf(pdf: Buffer): Generator<string> {
  const text = pdf.toString('latin1');
  for (const { index, 0: opening } of text.matchAll(/\bstream\r?\n/g)) {
    const start = index + opening.length;
    try {
      yield inflateSync(pdf.subarray(start, text.indexOf('endstream', start))).toString('latin1');
    } catch {
      // A picture or a font that is not packed this way.
    }
  }
}

/** The table that says which letter a number is. */
function lettersOf(table: string): Map<number, string> {
  const letters = new Map<number, string>();
  const letter = (hex: string) => Buffer.from(hex, 'hex').swap16().toString('utf16le');
  for (const [, block] of table.matchAll(/beginbfchar(.*?)endbfchar/gs)) {
    for (const [, number, to] of block.matchAll(/<(\w+)>\s*<(\w+)>/g)) {
      letters.set(parseInt(number, 16), letter(to));
    }
  }
  for (const [, block] of table.matchAll(/beginbfrange(.*?)endbfrange/gs)) {
    for (const [, from, to, first] of block.matchAll(/<(\w+)>\s*<(\w+)>\s*<(\w+)>/g)) {
      for (let number = parseInt(from, 16); number <= parseInt(to, 16); number++) {
        const code = parseInt(first, 16) + number - parseInt(from, 16);
        letters.set(number, String.fromCharCode(code));
      }
    }
  }
  return letters;
}

/** Every letter has two bytes, written as <0041> or as (..) with a backslash in front of some. */
function* numbersIn(page: string): Generator<number> {
  for (const [, hex, plain] of page.matchAll(/<([0-9A-Fa-f]+)>|\(((?:\\.|[^\\)])*)\)/gs)) {
    const bytes =
      hex === undefined
        ? Buffer.from(
            plain.replace(/\\(.)/gs, (_, sign: string) => ESCAPED[sign] ?? sign),
            'latin1',
          )
        : Buffer.from(hex, 'hex');
    for (let at = 0; at + 1 < bytes.length; at += 2) {
      yield bytes.readUInt16BE(at);
    }
  }
}

const ESCAPED: Readonly<Record<string, string | undefined>> = {
  n: '\n',
  r: '\r',
  t: '\t',
  b: '\b',
  f: '\f',
};
