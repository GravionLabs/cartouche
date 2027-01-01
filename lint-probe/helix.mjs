// The rules of Helix hold where `pnpm lint` runs them: a color of a control and a raw control are reported, in a file
// and inline in a component, and the two files that set colors on purpose pass. The probes are texts given under the
// name of a file of the workspace, so that the project's own configuration matches them.
import { ESLint } from 'eslint';
import stylelint from 'stylelint';

const COLOR = '--h-button-primary-background: red';
const BUTTON = '<button type="button">Go</button>';
// angular-eslint reads only the templates of a component whose decorator is the one of Angular.
const inline = (key, value) =>
  `import { Component } from '@angular/core';\n\n@Component({\n  ${key}: \`\n    ${value}\n  \`,\n})\nclass Probe {}\n`;

/** The lines on which Stylelint reports a color of a control. */
async function colors(codeFilename, code) {
  const { results } = await stylelint.lint({ code, codeFilename });
  return results[0].warnings
    .filter((w) => w.rule === 'property-disallowed-list')
    .map((w) => w.line);
}

/** The lines on which ESLint reports a raw control. */
async function controls(filePath, code) {
  const results = await new ESLint().lintText(code, { filePath });
  return results
    .flatMap((result) => result.messages)
    .filter((message) => message.ruleId === 'helix/no-raw-control')
    .map((message) => message.line);
}

/** What is probed, the reported lines and the expected ones.
 * @type {[string, Promise<number[]>, number[]][]} */
const PROBES = [
  ['a style sheet', colors('packages/editor/src/probe.css', `a {\n  ${COLOR};\n}\n`), [2]],
  ['inline styles', colors('apps/web/src/probe.ts', inline('styles', `a { ${COLOR}; }`)), [5]],
  ['high contrast', colors('packages/editor/src/theme/high-contrast.css', `a { ${COLOR}; }`), []],
  ['VS Code', colors('apps/vscode/src/webview/styles.css', `a { ${COLOR}; }`), []],
  ['a template', controls('packages/editor/src/probe.html', `${BUTTON}\n`), [1]],
  ['an inline template', controls('apps/web/src/probe.ts', inline('template', BUTTON)), [5]],
];

let failed = false;
for (const [name, found, expected] of PROBES) {
  const lines = (await found).join();
  if (lines === expected.join()) continue;
  failed = true;
  console.error(
    `lint probe: ${name}: reported on the lines [${lines}], expected [${expected.join()}]`,
  );
}
if (failed) process.exit(1);
console.log('lint probe: the rules of Helix hold');
