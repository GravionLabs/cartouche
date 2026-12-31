import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { contributes } = JSON.parse(read('../package.json')) as {
  contributes: { commands: { command: string }[]; customEditors: { viewType: string }[] };
};
const commands = contributes.commands.map(({ command }) => command);
const editors = contributes.customEditors.map(({ viewType }) => viewType);
const section = read('../../../docs/guide/vscode.md')
  .split('\n## Commands\n')[1]!
  .split('\n## ')[0]!;
const examples = [...section.matchAll(/```jsonc\n([\s\S]*?)```/g)].map(
  ([, json]) => JSON.parse(json!) as unknown,
);

describe('the ids in the guide', () => {
  it('are those of the commands of the extension, each once', () => {
    // The second column of the table.
    const listed = section
      .split('\n')
      .filter((line) => line.startsWith('|'))
      .flatMap((line) => line.split('|')[2]!.match(/cartouche\.[\w.]+/g) ?? []);
    expect(listed.sort()).toEqual([...commands].sort());
  });

  it('name the editor of the extension', () => {
    expect(editors).toEqual(['cartouche.diagram']);
    expect(section).toContain('has the id `cartouche.diagram`');
  });

  it('are used in an example for keybindings.json', () => {
    const [bindings] = examples as [{ command: string; when: string }[]];
    expect(commands).toContain(bindings[0]!.command);
    expect(bindings[0]!.when).toBe(`activeCustomEditorId == ${editors[0]}`);
  });

  it('are used in an example for workbench.editorAssociations', () => {
    const [, settings] = examples as [unknown, Record<string, Record<string, string>>];
    expect(Object.values(settings['workbench.editorAssociations']!)).toEqual(editors);
  });
});
