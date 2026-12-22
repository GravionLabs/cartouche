import { loadStylesheet } from './load-stylesheet';

const links = (href: string) => [...document.head.querySelectorAll(`link[href="${href}"]`)];

describe('loadStylesheet', () => {
  it('adds a sheet once, before the styles that are there', async () => {
    const first = loadStylesheet('once.css');
    const second = loadStylesheet('once.css');

    expect(links('once.css')).toEqual([document.head.firstElementChild]);
    links('once.css')[0]!.dispatchEvent(new Event('load'));
    await Promise.all([first, second]);
  });

  it('says that a sheet did not arrive, and tries again with the next call', async () => {
    const failed = loadStylesheet('gone.css');
    links('gone.css')[0]!.dispatchEvent(new Event('error'));

    await expect(failed).rejects.toThrow('gone.css could not be loaded');
    expect(links('gone.css')).toEqual([]);

    const again = loadStylesheet('gone.css');
    links('gone.css')[0]!.dispatchEvent(new Event('load'));
    await again;
  });
});
