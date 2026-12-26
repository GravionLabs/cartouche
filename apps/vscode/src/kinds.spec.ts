import { readFileSync } from 'node:fs';
import { diagramEnding, yamlEnding } from './kinds';

describe('diagramEnding', () => {
  it.each([
    ['/w/a.uml.yaml', '.uml.yaml'],
    ['/w/a.uml.json', '.uml.json'],
    ['/w/a.ER.JSON', '.er.json'],
    ['/w/a.json', undefined],
    ['/w/package.json', undefined],
    ['/w/a.uml.json.bak', undefined],
  ])('of %s is %s', (name, ending) => {
    expect(diagramEnding(name)).toBe(ending);
  });

  it('has a schema in package.json for every JSON ending, the one of the YAML form', () => {
    const { contributes, activationEvents } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    );
    expect(contributes.jsonValidation).toEqual(
      contributes.yamlValidation.map(({ fileMatch, url }: { fileMatch: string; url: string }) => ({
        fileMatch: fileMatch.replace(/yaml$/, 'json'),
        url,
      })),
    );
    for (const { fileMatch } of contributes.jsonValidation) {
      expect(diagramEnding(fileMatch)).toBe(fileMatch.slice(1));
    }
    // A JSON file that is opened alone activates the extension too.
    expect(activationEvents).toContain('onLanguage:json');
  });
});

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
