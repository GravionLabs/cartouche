// The choices of a PNG; the plain picture is tested in `shell-menus.spec.ts`.

import { type PngOptions, svgToPng } from './png';

describe('svgToPng with options', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** `svgToPng` of an image of this size, with what it did on the canvas. */
  const draw = async (width: number, height: number, options: PngOptions) => {
    const calls: unknown[] = [];
    vi.stubGlobal(
      'Image',
      class {
        readonly naturalWidth = width;
        readonly naturalHeight = height;
        src = '';
        decode = async () => {};
      },
    );
    const context = {
      fillStyle: '',
      fillRect: (...args: number[]) => calls.push(['fill', ...args]),
      drawImage: (_: unknown, ...args: number[]) => calls.push(['draw', ...args]),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => {
      done({ arrayBuffer: async () => new Uint8Array([1]).buffer } as Blob);
    });
    return { png: await svgToPng('<svg/>', options), calls };
  };

  it.each([1, 3, 4])(
    'draws the SVG at %s times its size, without white under it',
    async (scale) => {
      const { png, calls } = await draw(100, 40, { scale, onWhite: false });

      expect(png).toEqual({ content: new Uint8Array([1]) });
      expect(calls).toEqual([['draw', 0, 0, 100 * scale, 40 * scale]]);
    },
  );

  it('says that it was reduced below the wanted scale, also above the usual one', async () => {
    const { png } = await draw(5_000, 100, { scale: 4 });

    expect(png.reducedTo).toBe(16_384 / 5_000);
  });
});
