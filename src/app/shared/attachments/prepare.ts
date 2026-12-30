import { TextKey } from '../../core/i18n/text-key';
import { drawPhoto } from './photo';

const MEGABYTE = 1024 * 1024;
const LARGEST_FILE = 10 * MEGABYTE;
/** Photos arrive much smaller than they are, but have to fit into the memory of a phone first. */
const LARGEST_PHOTO = 100 * MEGABYTE;
const LARGEST_LOGO = MEGABYTE;
const LOGO_SIDE = 1000;
/** The limit of the API, with room for the ending. */
const LONGEST_NAME = 190;

type Content = 'jpeg' | 'png' | 'pdf' | 'heic' | 'other';

/** A file as it is sent. */
export interface Prepared {
  readonly file: Blob;
  readonly fileName: string;
  /** Tells photos apart that are all called "image.jpg". */
  readonly preview?: ImageBitmap;
}

/** Why a file cannot be sent, and never will be as it is. */
export interface Refused {
  readonly refused: TextKey;
}

/**
 * Turns what a person has chosen into what the server takes. The copy no longer needs the file: a phone
 * takes back its permission to read it, and a mechanic may have deleted the photo by then.
 */
export async function prepare(chosen: File): Promise<Prepared | Refused> {
  if (chosen.size > LARGEST_PHOTO) {
    return { refused: 'files.tooLarge' };
  }
  try {
    const content = await contentOf(chosen);
    if (content === 'pdf') {
      return chosen.size > LARGEST_FILE
        ? { refused: 'files.tooLarge' }
        : {
            file: new Blob([await chosen.arrayBuffer()], { type: 'application/pdf' }),
            fileName: nameOf(chosen, 'pdf'),
          };
    }
    if (content === 'other' && !chosen.type.startsWith('image/')) {
      return { refused: 'files.wrongType' };
    }
    return await preparePhoto(chosen, content);
  } catch {
    // It was moved or deleted, or is in a cloud that cannot be reached now.
    return { refused: 'files.unreadable' };
  }
}

async function preparePhoto(chosen: File, content: Content): Promise<Prepared | Refused> {
  try {
    const { file, preview } = await drawPhoto(chosen);
    return { file, preview, fileName: nameOf(chosen, 'jpg') };
  } catch {
    // Only Apple's browsers read the photos of an iPhone as they are.
    return { refused: content === 'heic' ? 'files.heic' : 'files.damagedPhoto' };
  }
}

/** A logo keeps its transparent background, unless it is too large then. */
export async function prepareLogo(chosen: File): Promise<{ readonly file: Blob } | Refused> {
  if (chosen.size > LARGEST_PHOTO) {
    return { refused: 'shop.logoTooLarge' };
  }
  try {
    const type = (await contentOf(chosen)) === 'jpeg' ? 'image/jpeg' : 'image/png';
    const { file } = await drawPhoto(chosen, { longestSide: LOGO_SIDE, type });
    return file.size <= LARGEST_LOGO
      ? { file }
      : { file: (await drawPhoto(chosen, { longestSide: LOGO_SIDE, type: 'image/jpeg' })).file };
  } catch {
    return { refused: 'shop.logoUnreadable' };
  }
}

/** What a file is and not what it is called, because the server compares the same first bytes. */
async function contentOf(file: Blob): Promise<Content> {
  const start = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  if (start.startsWith('\xff\xd8\xff')) {
    return 'jpeg';
  }
  if (start.startsWith('\x89PNG')) {
    return 'png';
  }
  if (start.startsWith('%PDF-')) {
    return 'pdf';
  }
  return /^ftyp(hei|hev|mif1|msf1)/.test(start.slice(4)) ? 'heic' : 'other';
}

/** The ending says what the file has become. Characters that cannot be seen go, the server refuses some of them. */
function nameOf({ name }: File, ending: string): string {
  const own = name
    .replace(/\.[^.]*$/, '')
    .replace(/\p{C}/gu, '')
    .trim()
    .slice(0, LONGEST_NAME)
    .replace(/\p{Cs}/gu, '');
  return `${own || 'CarService'}.${ending}`;
}
