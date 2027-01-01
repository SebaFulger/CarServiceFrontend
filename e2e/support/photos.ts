import { Page } from '@playwright/test';

export interface Photo {
  readonly name: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

/** What the camera writes into a photo, and 46.77 north, 23.59 east. None of it may be stored. */
export const CAMERA = 'QaCamera';
export const PLACE = [degrees(46, 7700), degrees(23, 5900)] as const;

/**
 * A photo as a phone takes it: 3000 by 2000 pixels, held upright, with the camera and the place in it. Every number
 * gives another picture.
 */
export async function takePhoto(page: Page, number: number): Promise<Photo> {
  const drawn = await page.evaluate((hue) => {
    const canvas = document.createElement('canvas');
    canvas.width = 3000;
    canvas.height = 2000;
    const context = canvas.getContext('2d');
    if (context === null) {
      throw new Error('There is nothing to draw on');
    }
    for (let x = 0; x < 30; x++) {
      for (let y = 0; y < 20; y++) {
        context.fillStyle = `hsl(${hue * 50 + x * y} 70% ${20 + ((x * 7 + y * 13 + hue) % 60)}%)`;
        context.fillRect(x * 100, y * 100, 100, 100);
      }
    }
    return canvas.toDataURL('image/jpeg', 0.9);
  }, number);
  const jpeg = Buffer.from(drawn.split(',')[1], 'base64');
  // WebKit writes a segment of its own here, and a camera writes only one.
  let start = 2;
  while (jpeg.readUInt16BE(start) >= 0xffe0 && jpeg.readUInt16BE(start) <= 0xffef) {
    start += 2 + jpeg.readUInt16BE(start + 2);
  }
  return {
    name: `IMG_${number}.jpg`,
    mimeType: 'image/jpeg',
    buffer: Buffer.concat([jpeg.subarray(0, 2), exif(), jpeg.subarray(start)]),
  };
}

function degrees(whole: number, hundredths: number): Buffer {
  const block = Buffer.alloc(24);
  [whole, 1, hundredths, 100, 0, 1].forEach((value, index) => {
    block.writeUInt32BE(value, index * 4);
  });
  return block;
}

/** Orientation 6, which means turned to the right, the name of the camera, and the place. */
function exif(): Buffer {
  const directory = (entries: readonly (readonly [number, number, number, number])[]) => {
    const block = Buffer.alloc(2 + entries.length * 12 + 4);
    block.writeUInt16BE(entries.length, 0);
    entries.forEach(([tag, type, count, value], index) => {
      const at = 2 + index * 12;
      block.writeUInt16BE(tag, at);
      block.writeUInt16BE(type, at + 2);
      block.writeUInt32BE(count, at + 4);
      block.writeUInt32BE(value, at + 8);
    });
    return block;
  };
  const make = Buffer.from(`${CAMERA}\0\0`);
  const main = 8;
  const makeAt = main + 2 + 3 * 12 + 4;
  const placeAt = makeAt + make.length;
  const north = placeAt + 2 + 4 * 12 + 4;
  const letter = (text: string) => text.charCodeAt(0) << 24;
  const body = Buffer.concat([
    Buffer.from('Exif\0\0MM\0*\0\0\0\x08', 'latin1'),
    directory([
      [0x010f, 2, make.length, makeAt],
      [0x0112, 3, 1, 6 << 16],
      [0x8825, 4, 1, placeAt],
    ]),
    make,
    directory([
      [1, 2, 2, letter('N')],
      [2, 5, 3, north],
      [3, 2, 2, letter('E')],
      [4, 5, 3, north + 24],
    ]),
    ...PLACE,
  ]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}
