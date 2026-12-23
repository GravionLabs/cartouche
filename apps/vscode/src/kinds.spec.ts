import { readFileSync } from 'node:fs';
import { yamlEnding } from './kinds';

describe('yamlEnding', () => {
  it.each([
    ['/w/a.uml.yaml', '.uml.yaml'],
    ['/w/a.ER.YAML', '.er.yaml'],
    ['/w/a.er.json', undefined],
    ['/w/a.yaml', undefined],
  ])('of %s is %s', (name, ending) => {
    expect(yamlEnding(name)).toBe(ending);
  });

  it('has a custom editor and a schema for every ending in package.json', () => {
    const { contributes } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    );
    const patterns = ['*.uml.yaml', '*.er.yaml'];
    for (const pattern of patterns) expect(yamlEnding(pattern)).toBe(pattern.slice(1));
    expect(contributes.customEditors[0].selector).toEqual(
      patterns.map((filenamePattern) => ({ filenamePattern })),
    );
    expect(contributes.yamlValidation.map((v: { fileMatch: string }) => v.fileMatch)).toEqual(
      patterns,
    );
  });
});
