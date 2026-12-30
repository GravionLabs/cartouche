import { isFar } from './far-zoom';

describe('isFar', () => {
  it.each([0.02, 0.1, 0.3333])('is far at %f, where the text of a card is below 4 px', (scale) => {
    expect(isFar(scale)).toBe(true);
  });

  it.each([1 / 3, 0.34, 1, 4])('is not far at %f, where the text is 4 px or more', (scale) => {
    expect(isFar(scale)).toBe(false);
  });
});
