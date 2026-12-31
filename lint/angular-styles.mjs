// A syntax of Stylelint for the inline styles of Angular components: it reads the text of every `styles` property of a
// TypeScript file and blanks the rest, so that a finding names the line and column of the file.
import postcss from 'postcss';
import safeParser from 'postcss-safe-parser';
import ts from 'typescript';

/** `source` with everything but the text of the `styles` of its components replaced by spaces. */
export function stylesOf(source) {
  const file = ts.createSourceFile('component.ts', source, ts.ScriptTarget.Latest, true);
  const spans = [];
  const take = (node) => {
    if (ts.isArrayLiteralExpression(node)) node.elements.forEach(take);
    else if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
      // without the quotes
      spans.push([node.getStart() + 1, node.getEnd() - 1]);
    }
  };
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText() === 'styles') take(node.initializer);
    else ts.forEachChild(node, visit);
  };
  visit(file);
  const blank = (text) => text.replace(/[^\r\n]/g, ' ');
  let css = '';
  let end = 0;
  for (const [from, to] of spans) {
    css += blank(source.slice(end, from)) + source.slice(from, to);
    end = to;
  }
  return css + blank(source.slice(end));
}

export default {
  parse: (source, options) => safeParser(stylesOf(String(source)), options),
  stringify: postcss.stringify,
};
