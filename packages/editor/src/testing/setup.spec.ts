// axe-core, when imported into a page without `elementsFromPoint`, installs one of its own that calls
// `elementFromPoint`, which jsdom lacks. The spec files share their page, so the one of the setup has
// to be there first.
import { axeFindings } from './axe';

describe('the setup of the tests', () => {
  it('answers where a line was dropped, also with axe-core loaded', () => {
    // Without a use the bundler drops the import, and axe-core with it.
    expect(axeFindings).toBeTypeOf('function');
    expect(document.elementsFromPoint(0, 0)).toEqual([]);
  });
});
