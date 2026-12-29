/** Enough to read a plate and to see a scratch, at half a megabyte to one. */
const LONGEST_SIDE = 2048;
/** The pixels of an ordinary photo of that size. A panorama may use them for its width, or it would be a strip. */
const MOST_PIXELS = LONGEST_SIDE * 1536;
const PANORAMA = 2;
const PREVIEW_SIDE = 160;
const QUALITY = 0.85;

interface Size {
  readonly width: number;
  readonly height: number;
}

interface Limits {
  readonly longestSide: number;
  readonly type: 'image/jpeg' | 'image/png';
}

export interface DrawnPhoto {
  readonly file: Blob;
  readonly preview: ImageBitmap;
}

/**
 * Draws a photo again, smaller and the right way up. Nothing but the picture is left then: not where it was
 * taken, and not with what. Fails if the browser cannot read it.
 *
 * It is decoded by `createImageBitmap`, because the policy of the page keeps `<img>` from showing a file.
 */
export async function drawPhoto(
  photo: Blob,
  { longestSide, type }: Limits = { longestSide: LONGEST_SIDE, type: 'image/jpeg' },
): Promise<DrawnPhoto> {
  const { source, stored, orientation } = await readJpeg(photo);
  const bitmap = await decode(source, stored, longestSide);
  const canvas = document.createElement('canvas');
  try {
    const { width, height } = stored === undefined ? fit(bitmap, longestSide) : bitmap;
    const onItsSide = orientation >= 5;
    canvas.width = onItsSide ? height : width;
    canvas.height = onItsSide ? width : height;
    const pen = canvas.getContext('2d');
    if (pen === null) {
      throw new Error('There is no memory left to draw on');
    }
    if (type === 'image/jpeg') {
      // A JPEG has no transparency. Without this, the background of a drawing would turn black.
      pen.fillStyle = 'white';
      pen.fillRect(0, 0, canvas.width, canvas.height);
    }
    pen.setTransform(...turn(orientation, width, height));
    pen.drawImage(bitmap, 0, 0, width, height);
    const file = await toFile(canvas, type);
    return { file, preview: await toPreview(canvas) };
  } finally {
    bitmap.close();
    // Safari keeps the memory of a canvas for a while, and six photos in a row would add up.
    canvas.width = 0;
  }
}

/** Reduced while it is decoded, so that the memory never holds a panorama and its copy. */
function decode(source: Blob, stored: Size | undefined, longestSide: number): Promise<ImageBitmap> {
  if (stored === undefined) {
    return createImageBitmap(source);
  }
  const { width, height } = fit(stored, longestSide);
  return createImageBitmap(source, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: 'high',
  });
}

function fit({ width, height }: Size, longestSide: number): Size {
  const longest = Math.max(width, height);
  const bySide = longestSide / longest;
  const byPixels = Math.sqrt(MOST_PIXELS / (width * height));
  const wide = longest / Math.min(width, height) > PANORAMA && longestSide === LONGEST_SIDE;
  const scale = Math.min(1, wide ? byPixels : bySide);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** How the stored picture has to be turned and mirrored, for each of the eight values of the EXIF standard. */
function turn(
  orientation: number,
  width: number,
  height: number,
): [number, number, number, number, number, number] {
  switch (orientation) {
    case 2:
      return [-1, 0, 0, 1, width, 0];
    case 3:
      return [-1, 0, 0, -1, width, height];
    case 4:
      return [1, 0, 0, -1, 0, height];
    case 5:
      return [0, 1, 1, 0, 0, 0];
    case 6:
      return [0, 1, -1, 0, height, 0];
    case 7:
      return [0, -1, -1, 0, height, width];
    case 8:
      return [0, -1, 1, 0, 0, width];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

function toFile(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (file) => {
        if (file === null) {
          reject(new Error('There is no memory left for the photo'));
        } else {
          resolve(file);
        }
      },
      type,
      QUALITY,
    );
  });
}

function toPreview(canvas: HTMLCanvasElement): Promise<ImageBitmap> {
  const { width, height } = canvas;
  const scale = Math.min(1, PREVIEW_SIDE / Math.min(width, height));
  return createImageBitmap(canvas, {
    resizeWidth: Math.max(1, Math.round(width * scale)),
    resizeHeight: Math.max(1, Math.round(height * scale)),
  });
}

interface JpegPhoto {
  /** The photo without its note on how it was held. */
  readonly source: Blob;
  /** Its size before it is turned. */
  readonly stored?: Size;
  readonly orientation: number;
}

const UPRIGHT = 1;

/**
 * Reads how large a JPEG is and how the phone was held, and takes that note out: some versions of Safari
 * turn the photo by themselves and others do not, so nobody but us may. Any other photo stays as it is.
 */
async function readJpeg(photo: Blob): Promise<JpegPhoto> {
  const bytes = new DataView(await photo.arrayBuffer());
  let orientation: number | undefined;
  let stored: Size | undefined;
  let at = 0;
  try {
    at = bytes.getUint16(0) === 0xffd8 ? 2 : bytes.byteLength;
    while (stored === undefined && at + 4 <= bytes.byteLength) {
      const marker = bytes.getUint16(at);
      if (marker === 0xffe1 && bytes.getUint32(at + 4) === 0x45786966) {
        // A photo that was edited may have two. Browsers go by the first, so the others must not count.
        const found = takeOrientation(bytes, at + 10);
        orientation ??= found;
      } else if (isFrame(marker)) {
        stored = { width: bytes.getUint16(at + 7), height: bytes.getUint16(at + 5) };
      }
      at += 2 + bytes.getUint16(at + 2);
    }
  } catch (error) {
    if (!(error instanceof RangeError)) {
      throw error;
    }
    // It breaks off in its header. The browser decides whether there is anything to see.
  }
  if (stored !== undefined && !hasEnd(bytes, at)) {
    // Safari would make a black picture of it, and nobody would notice until the photo is needed.
    throw new Error('The photo breaks off');
  }
  const known = stored !== undefined && stored.width > 0 && stored.height > 0;
  return {
    source: new Blob([bytes], { type: photo.type }),
    stored: known ? stored : undefined,
    orientation: orientation ?? UPRIGHT,
  };
}

/** The segments that start the picture itself, of which there are many kinds. */
function isFrame(marker: number): boolean {
  return marker >= 0xffc0 && marker <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(marker);
}

/** Looks for the mark at the end from there, because some phones put a short film behind the photo. */
function hasEnd(bytes: DataView, start: number): boolean {
  for (let at = bytes.byteLength - 2; at >= start; at--) {
    if (bytes.getUint8(at) === 0xff && bytes.getUint8(at + 1) === 0xd9) {
      return true;
    }
  }
  return false;
}

function takeOrientation(bytes: DataView, start: number): number | undefined {
  const little = bytes.getUint16(start) === 0x4949;
  const directory = start + bytes.getUint32(start + 4, little);
  const entries = bytes.getUint16(directory, little);
  for (let entry = directory + 2; entry < directory + 2 + entries * 12; entry += 12) {
    if (bytes.getUint16(entry, little) === 0x0112) {
      const orientation = bytes.getUint16(entry + 8, little);
      bytes.setUint16(entry + 8, UPRIGHT, little);
      return orientation;
    }
  }
  return undefined;
}
