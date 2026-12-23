import { kindRegistry } from '../kinds';
import { kinds } from './kinds';

it('has an editor for every kind of the extension host', () => {
  expect(kinds.map(({ id }) => id)).toEqual(kindRegistry.all().map(({ id }) => id));
});
