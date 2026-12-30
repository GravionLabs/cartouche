import { dialogExtensions, importFile, importFormats } from './import-file';

const format = (id: string) => importFormats().find((found) => found.id === id)!;
const read = (name: string, content: string, id?: string) =>
  importFile(`/work/${name}`, name, content, id === undefined ? undefined : format(id));

describe('the formats to import', () => {
  it('are those of the importers, each once', () => {
    expect(
      importFormats()
        .map(({ label }) => label)
        .sort(),
    ).toEqual(['DBML', 'Docker Compose', 'Mermaid', 'PlantUML', 'SQL']);
  });

  it('give a file dialog their endings', () => {
    expect(dialogExtensions(format('mermaid'))).toEqual(['mmd', 'mermaid']);
    expect(dialogExtensions(format('compose'))).toEqual(['yaml', 'yml']);
  });
});

describe('a file that is imported', () => {
  it.each([
    ['shop.mmd', 'erDiagram\n  Customer\n', '.er.yaml', 'er-diagram'],
    ['shop.mmd', 'classDiagram\n  class Order\n', '.uml.yaml', 'class-diagram'],
    ['shop.MMD', 'flowchart LR\n  a --> b\n', '.flow.yaml', 'flowchart'],
    ['shop.sql', 'CREATE TABLE customer (id int);', '.er.yaml', 'er-diagram'],
    ['compose.dev.yml', 'services: {}\n', '.uml.yaml', 'deployment'],
    ['shop.compose.yaml', 'services:\n  web:\n    image: nginx\n', '.uml.yaml', 'deployment'],
  ])('%s becomes the diagram of its content', async (name, content, ending, kind) => {
    const result = await read(name, content);
    expect(result).toMatchObject({ name: name.slice(0, name.lastIndexOf('.')), ending });
    expect(result.yaml).toContain(`kind: ${kind}`);
  });

  it('says what is left out', async () => {
    const result = await read('shop.mmd', 'erDiagram\n  Customer\n  style Customer fill:#f00\n');
    expect(result).toMatchObject({ notes: ['Styles are left out.'] });
  });

  it('that cannot be read is named with line and column', async () => {
    const result = await read('bad.mmd', 'classDiagram\n  class Order {\n');
    expect(result.yaml).toBeUndefined();
    expect(result).toHaveProperty('problem', expect.stringMatching(/^\/work\/bad\.mmd:\d+:\d+: ./));
  });

  it.each([
    ['notes.txt', 'text'],
    ['empty.cs', ''],
    ['compose.yaml', 'kind: deployment-diagram\nversion: 1\nname: A\n'],
  ])('%s, which no importer reads, is named with the reason', async (name, content) => {
    expect(await read(name, content)).toEqual({
      problem: `/work/${name}: There is no importer for "${name}".`,
    });
  });

  it('needs no name of the chosen format but its ending', async () => {
    expect(await read('stack.yml', 'services: {}\n', 'compose')).toMatchObject({
      name: 'stack',
      yaml: expect.stringContaining('kind: deployment-diagram'),
    });
    expect(await read('stack.yml', 'services: {}\n')).toHaveProperty('problem');
  });

  it('is read by an importer of the chosen format only', async () => {
    expect(await read('shop.sql', 'CREATE TABLE a (id int);', 'mermaid')).toEqual({
      problem: '/work/shop.sql: There is no Mermaid importer for "shop.sql".',
    });
  });
});
