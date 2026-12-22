import { describe, expect, it } from 'vitest';
import { parseAttributeLine } from './attribute-line';

describe('an attribute as one line', () => {
  it.each([
    ['id: uuid key', { name: 'id', type: 'uuid', key: true }],
    ['email: text unique optional', { name: 'email', type: 'text', unique: true, optional: true }],
    [
      ' customer_id :uuid  foreign key ',
      { name: 'customer_id', type: 'uuid', foreign: true, key: true },
    ],
    ['total: decimal(10, 2)', { name: 'total', type: 'decimal(10, 2)' }],
    ['total: numeric (10, 2) optional', { name: 'total', type: 'numeric (10, 2)', optional: true }],
    ['tags: list<text, 3>', { name: 'tags', type: 'list<text, 3>' }],
    ['phone', { name: 'phone', type: '' }],
    ['phone optional', { name: 'phone', type: '', optional: true }],
  ])('reads "%s"', (line, attribute) => {
    expect(parseAttributeLine(line)).toEqual({ attribute });
  });

  it.each([
    ['', 'The name is missing.'],
    [': uuid', 'The name is missing.'],
    ['first name: text', 'A name has no spaces.'],
    ['id:', 'The type after ":" is missing.'],
    ['id: key', 'The type after ":" is missing.'],
    ['total: decimal(10, 2', 'A bracket of the type is not closed.'],
    [
      'email: text uniqe',
      '"uniqe" is not key, foreign, unique or optional. A type with spaces goes into the type field of the added attribute.',
    ],
    [
      'email text',
      '"text" is not key, foreign, unique or optional. Is the ":" before the type missing?',
    ],
  ])('explains what is wrong with "%s"', (line, error) => {
    expect(parseAttributeLine(line)).toEqual({ error });
  });
});
