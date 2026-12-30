import { randomHex } from './random';

afterEach(() => vi.restoreAllMocks());

it('writes two hex digits for every byte, also for a small one', () => {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
    (array as Uint8Array).set([0, 10, 255]);
    return array;
  });

  expect(randomHex(3)).toBe('000aff');
});

it('is another one each time', () => {
  expect(randomHex(16)).toMatch(/^[0-9a-f]{32}$/);
  expect(randomHex(16)).not.toBe(randomHex(16));
});
