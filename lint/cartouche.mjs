// Own rules of this repository, as a plugin for oxlint.

/**
 * The core knows no concrete kind of diagram (ADR 0003): the id of one is not written as text, whether to compare
 * with it or for anything else. `.oxlintrc.json` names the ids and the places that may.
 */
const noConcreteKind = {
  meta: {
    schema: [
      {
        type: 'object',
        properties: { kinds: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const kinds = new Set(context.options[0]?.kinds);
    const check = (node, text) => {
      if (kinds.has(text)) {
        context.report({
          node,
          message: `"${text}" is a concrete kind of diagram; go through DiagramKind and the registry (ADR 0003).`,
        });
      }
    };
    return {
      Literal: (node) => check(node, node.value),
      TemplateLiteral: (node) => {
        if (node.expressions.length === 0) check(node, node.quasis[0].value.cooked);
      },
    };
  },
};

export default {
  meta: { name: 'cartouche' },
  rules: { 'no-concrete-kind': noConcreteKind },
};
