import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetOf, writeAssets } from '../src/lib/assets';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const specs = join(repo, 'docs/specs');
const schemas = readdirSync(specs).filter((file) => file.endsWith('.schema.json'));
const address = 'https://gravionlabs.github.io/cartouche/schemas/';

describe('the schemas of the site', () => {
  let out: string;
  const read = (file: string) => JSON.parse(readFileSync(join(out, 'schemas', file), 'utf8'));

  beforeAll(() => {
    out = mkdtempSync(join(tmpdir(), 'site-'));
    writeAssets(repo, out);
  });
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it('are all of docs/specs, each at the address of its $id', () => {
    expect(schemas).toContain('uml.schema.json');
    expect(readdirSync(join(out, 'schemas'))).toEqual(schemas);
    for (const file of schemas) expect(read(file).$id).toBe(`${address}${file}`);
  });

  it('hold what uml.schema.json refers to', () => {
    const { $id, oneOf } = read('uml.schema.json');
    for (const { $ref } of oneOf) {
      const target = new URL($ref, $id).href;
      expect(target.startsWith(address)).toBe(true);
      expect(read(target.slice(address.length)).$id).toBe(target);
    }
  });

  it('are served by the dev server', () => {
    const served = assetOf(repo, '/cartouche/schemas/uml.schema.json');
    expect(String(served)).toBe(readFileSync(join(specs, 'uml.schema.json'), 'utf8'));
  });
});
