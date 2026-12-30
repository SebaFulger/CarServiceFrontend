import { followTextSize } from './text-size';

describe('followTextSize', () => {
  let measured: (height: number) => void;

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: (entries: { contentRect: { height: number } }[]) => void) {
          measured = (height) => {
            callback([{ contentRect: { height } }]);
          };
        }
        observe = vi.fn();
      },
    );
    followTextSize();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.style.fontSize = '';
  });

  it.each([
    ['the usual setting', 17, '16px'],
    ['a larger one, in proportion', 25.5, '24px'],
    ['the largest, but no further than twice the size', 53, '32px'],
    ['the smallest, but never smaller than the design', 14, '16px'],
  ])('follows %s', (_setting, height, size) => {
    measured(height);

    expect(document.documentElement.style.fontSize).toBe(size);
  });

  it('follows a change while the app is open', () => {
    measured(17);
    measured(34);

    expect(document.documentElement.style.fontSize).toBe('32px');
  });
});
