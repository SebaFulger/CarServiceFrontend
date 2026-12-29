/** How the photos of a test were drawn. */
export interface Drawing {
  /** The photo as the browser was asked to decode it. */
  readonly source: Blob;
  readonly options?: ImageBitmapOptions;
  readonly canvas: HTMLCanvasElement;
  readonly transform: readonly number[];
}

/** jsdom neither decodes nor draws. Every photo is this large, unless it is asked for in another size. */
const DECODED = { width: 4032, height: 3024 };

/**
 * Stands in for the part of a browser that decodes, draws and encodes. What comes out is as long as its
 * number: the first photo has 1001 bytes, the second 1002.
 */
export function drawPhotos({ unreadable = false } = {}): readonly Drawing[] {
  const drawings: Drawing[] = [];
  let decoded: Pick<Drawing, 'source' | 'options'> | undefined;
  vi.stubGlobal(
    'createImageBitmap',
    (source: Blob | HTMLCanvasElement, options?: ImageBitmapOptions) => {
      if (unreadable) {
        return Promise.reject(new DOMException('Cannot decode', 'InvalidStateError'));
      }
      if (source instanceof Blob) {
        decoded = { source, options };
      }
      const { resizeWidth: width = DECODED.width, resizeHeight: height = DECODED.height } =
        options ?? {};
      return Promise.resolve({ width, height, close: () => undefined });
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    let transform: readonly number[] = [];
    return {
      fillRect: () => undefined,
      setTransform: (...values: number[]) => (transform = values),
      drawImage: () => {
        if (transform.length > 0 && decoded !== undefined) {
          const { width, height } = this;
          drawings.push({
            ...decoded,
            transform,
            canvas: Object.assign({}, { width, height }) as HTMLCanvasElement,
          });
        }
      },
    } as unknown as RenderingContext;
  } as HTMLCanvasElement['getContext']);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => {
    done(new Blob(['x'.repeat(1000 + drawings.length)], { type }));
  });
  return drawings;
}

/** The start of a JPEG, as a phone writes it that was held in this way. An editor may have added its own data. */
export function jpeg({
  orientation = 1,
  editedOrientation = undefined as number | undefined,
  width = 4032,
  height = 3024,
  name = 'image.jpg',
  complete = true,
} = {}): File {
  const word = (value: number) => [value >> 8, value & 0xff];
  const exif = (value: number) => [
    ...[0x45, 0x78, 0x69, 0x66, 0, 0],
    ...[0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8],
    ...[0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, ...word(value), 0, 0],
  ];
  const segment = (value: number) => [0xff, 0xe1, ...word(exif(value).length + 2), ...exif(value)];
  const frame = [8, ...word(height), ...word(width), 3];
  const bytes = [
    ...[0xff, 0xd8],
    ...segment(orientation),
    ...(editedOrientation === undefined ? [] : segment(editedOrientation)),
    ...[0xff, 0xc0, ...word(frame.length + 2), ...frame],
    ...[0xff, 0xda, 0, 2],
    ...(complete ? [0xff, 0xd9] : []),
  ];
  return new File([new Uint8Array(bytes)], name, { type: 'image/jpeg' });
}

export function pdf(name = 'factura.pdf', size = 100): File {
  return new File(['%PDF-1.7'.padEnd(size)], name, { type: 'application/pdf' });
}
