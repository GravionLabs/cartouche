import { opensAsText, type Opening } from './default-view';

const fresh: Opening = { view: 'text', asked: false, fromText: false, unsaved: false };

describe('opensAsText', () => {
  it('is so for a file opened anew when the setting says text', () => {
    expect(opensAsText(fresh)).toBe(true);
  });

  it.each([{ view: 'diagram' }, { asked: true }, { fromText: true }, { unsaved: true }])(
    'is not so with %o',
    (change) => {
      expect(opensAsText({ ...fresh, ...change })).toBe(false);
    },
  );
});
