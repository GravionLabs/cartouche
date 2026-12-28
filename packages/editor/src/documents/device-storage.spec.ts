import { DOCUMENT, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DeviceStorage } from './device-storage';

/** The storage of a program whose window is `defaultView`. */
function storageOf(defaultView: object | null): DeviceStorage {
  const injector = Injector.create({
    providers: [DeviceStorage, { provide: DOCUMENT, useValue: { defaultView } }],
  });
  return injector.get(DeviceStorage);
}

const refuse = () => {
  throw new Error('refused');
};

describe('DeviceStorage', () => {
  it('reads what was written, by key, in the storage of the window', () => {
    const values = new Map<string, string>();
    const storage = storageOf({
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
      },
    });

    storage.write('a', 'one');
    storage.write('b', '');

    expect([...values]).toEqual([
      ['a', 'one'],
      ['b', ''],
    ]);
    expect([storage.read('a'), storage.read('b'), storage.read('c')]).toEqual(['one', '', null]);
  });

  it('works in a program that provides nothing', () => {
    const storage = TestBed.inject(DeviceStorage);

    storage.write('cartouche.device-storage-spec', 'kept');

    expect(storage.read('cartouche.device-storage-spec')).toBe('kept');
  });

  it.each([
    [
      'blocked on access',
      Object.defineProperty({}, 'localStorage', { get: refuse }) as object | null,
    ],
    ['blocked on use', { localStorage: { getItem: refuse, setItem: refuse } }],
    ['full', { localStorage: { getItem: () => null, setItem: refuse } }],
    ['missing', {}],
    ['without a window', null],
  ])('gives nothing and loses the value without an error when it is %s', (_, window) => {
    const storage = storageOf(window);

    expect(() => storage.write('a', 'one')).not.toThrow();
    expect(storage.read('a')).toBeNull();
  });
});
