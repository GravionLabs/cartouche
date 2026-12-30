import { readFileSync } from 'node:fs';
import { fenceLanguages } from '@gravionlabs/cartouche-markdown';
import { baseName } from './export-formats';
import { diagramEnding, kindRegistry, yamlEnding } from './kinds';
import { diagramPath } from './new-diagram';

vi.mock('vscode', () => ({}));

describe('kindRegistry', () => {
  it('gives the Markdown preview its fences', () => {
    expect(fenceLanguages(kindRegistry)).toEqual(['uml', 'er', 'c4', 'mindmap', 'flow', 'dfd']);
  });
});

describe('diagramEnding', () => {
  it.each([
    ['/w/a.uml.yaml', '.uml.yaml'],
    ['/w/a.uml.json', '.uml.json'],
    ['/w/a.ER.JSON', '.er.json'],
    ['/w/a.c4.json', '.c4.json'],
    ['/w/a.mindmap.json', '.mindmap.json'],
    ['/w/a.flow.json', '.flow.json'],
    ['/w/a.dfd.json', '.dfd.json'],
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
    ['/w/a.C4.yaml', '.c4.yaml'],
    ['/w/a.MindMap.yaml', '.mindmap.yaml'],
    ['/w/a.Flow.yaml', '.flow.yaml'],
    ['/w/a.DFD.yaml', '.dfd.yaml'],
    ['/w/a.er.json', undefined],
    ['/w/a.yaml', undefined],
  ])('of %s is %s', (name, ending) => {
    expect(yamlEnding(name)).toBe(ending);
  });

  it('has a custom editor and a schema for every ending in package.json', () => {
    const { contributes } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    );
    const patterns = [
      '*.uml.yaml',
      '*.er.yaml',
      '*.c4.yaml',
      '*.mindmap.yaml',
      '*.flow.yaml',
      '*.dfd.yaml',
    ];
    // No kind of the registry is left out; the first pattern of a kind is that of its YAML files.
    expect(new Set(kindRegistry.all().map(({ filePatterns }) => filePatterns[0]))).toEqual(
      new Set(patterns),
    );
    for (const pattern of patterns) expect(yamlEnding(pattern)).toBe(pattern.slice(1));
    expect(contributes.customEditors[0].selector).toEqual(
      patterns.map((filenamePattern) => ({ filenamePattern })),
    );
    expect(contributes.yamlValidation.map((v: { fileMatch: string }) => v.fileMatch)).toEqual(
      patterns,
    );
  });

  it('activates and offers its commands for every ending', () => {
    const { contributes, activationEvents } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    );
    // Of the registry, so that a list that misses a kind fails here.
    const names = kindRegistry
      .all()
      .map(({ filePatterns }) => filePatterns[0]!.replaceAll('*', 'a'));
    for (const name of names) {
      expect(activationEvents).toContain(`workspaceContains:**/*${name.slice(1)}`);
    }
    const menus = contributes.menus as Record<string, { command: string; when: string }[]>;
    const conditions = Object.values(menus)
      .flat()
      // That one is for the files of other tools, see explorer-menu.spec.ts.
      .filter(({ command }) => command !== 'cartouche.importFile')
      .flatMap(({ when }) => /resourceFilename =~ \/(.*)\//.exec(when)?.[1] ?? []);
    expect(conditions.length).toBeGreaterThan(0);
    for (const condition of conditions) {
      for (const name of names) expect(name).toMatch(new RegExp(condition));
    }
  });
});

describe('the lists of endings in the code', () => {
  const endings = [
    ...new Set(kindRegistry.all().map(({ filePatterns }) => filePatterns[0]!.slice(1))),
  ];

  it.each(endings)('know %s, for the name of an export and of a new diagram', (ending) => {
    expect(baseName(`/w/shop${ending}`)).toBe('shop');
    expect(diagramPath(`/w/a${ending}`, '.other.yaml')).toBe('/w/a.other.yaml');
  });
});
