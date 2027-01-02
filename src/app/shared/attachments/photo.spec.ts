import { drawPhotos, jpeg } from '../../../testing/photos';
import { drawPhoto } from './photo';

describe('drawPhoto', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Where the four corners of the stored picture end up. */
  function corners([a, b, c, d, e, f]: readonly number[], width: number, height: number) {
    const at = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f].join();
    return [at(0, 0), at(width, 0), at(0, height), at(width, height)];
  }

  // The first row and the first column of the stored picture, as the EXIF standard names them.
  it.each([
    [1, 'top', 'left', ['0,0', '2048,0', '0,1536', '2048,1536']],
    [2, 'top', 'right', ['2048,0', '0,0', '2048,1536', '0,1536']],
    [3, 'bottom', 'right', ['2048,1536', '0,1536', '2048,0', '0,0']],
    [4, 'bottom', 'left', ['0,1536', '2048,1536', '0,0', '2048,0']],
    [5, 'left', 'top', ['0,0', '0,2048', '1536,0', '1536,2048']],
    [6, 'right', 'top', ['1536,0', '1536,2048', '0,0', '0,2048']],
    [7, 'right', 'bottom', ['1536,2048', '1536,0', '0,2048', '0,0']],
    [8, 'left', 'bottom', ['0,2048', '0,0', '1536,2048', '1536,0']],
  ])(
    'turns orientation %i, whose first row is %s and first column %s',
    async (orientation, _row, _column, expected) => {
      const drawings = drawPhotos();

      await drawPhoto(jpeg({ orientation }));

      const [{ canvas, transform, options }] = drawings;
      expect([options?.resizeWidth, options?.resizeHeight]).toEqual([2048, 1536]);
      expect([canvas.width, canvas.height]).toEqual(orientation < 5 ? [2048, 1536] : [1536, 2048]);
      expect(corners(transform, 2048, 1536)).toEqual(expected);
    },
  );

  it('does not let the browser turn the photo as well', async () => {
    const drawings = drawPhotos();

    await drawPhoto(jpeg({ orientation: 6 }));

    const upright = new Uint8Array(await jpeg({ orientation: 1 }).arrayBuffer());
    expect(new Uint8Array(await drawings[0].source.arrayBuffer())).toEqual(upright);
  });

  it('goes by the first of two notes about how the phone was held, like a browser', async () => {
    const drawings = drawPhotos();

    await drawPhoto(jpeg({ orientation: 6, editedOrientation: 1 }));
    await drawPhoto(jpeg({ orientation: 1, editedOrientation: 6 }));

    expect(drawings.map(({ canvas }) => [canvas.width, canvas.height])).toEqual([
      [1536, 2048],
      [2048, 1536],
    ]);
  });

  it.each([
    ['a photo', 4032, 3024, 2048, 1536],
    ['a wide photo', 4000, 2250, 2048, 1152],
    // Two thousand pixels for its width would leave 453 for its height, and no plate could be read.
    ['a panorama', 16382, 3628, 3769, 835],
    ['a small photo', 640, 480, 640, 480],
  ])('sends %s of %i by %i pixels with %i by %i', async (_what, width, height, ...expected) => {
    const drawings = drawPhotos();

    await drawPhoto(jpeg({ width, height }));

    expect([drawings[0].canvas.width, drawings[0].canvas.height]).toEqual(expected);
  });

  it('refuses a photo that breaks off, which Safari would turn into a black one', async () => {
    drawPhotos();

    await expect(drawPhoto(jpeg({ complete: false }))).rejects.toThrow();
  });

  it('leaves it to the browser when the header breaks off or it is no JPEG', async () => {
    const drawings = drawPhotos();

    await drawPhoto(jpeg().slice(0, 20));
    await drawPhoto(new File(['\x89PNG'], 'desen.png'));

    expect(drawings.map(({ options }) => options)).toEqual([undefined, undefined]);
    expect(drawings.map(({ canvas }) => canvas.width)).toEqual([2048, 2048]);
  });
});
