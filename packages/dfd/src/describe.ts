import { count, listed, sentence } from '@gravionlabs/cartouche-drawing';
import { nestingOf } from '@gravionlabs/cartouche-format';
import { crossingsOf } from './crossings';
import type { DataFlow, DataFlowDiagram, DataFlowElement, DataFlowElementType } from './model';
import { inBoundaries } from './nesting';

/** `Flow from Customer to Web across the trust boundary Cloud: address (HTTPS).` */
function flowSentence(
  { text, protocol }: DataFlow,
  from: string,
  to: string,
  crossed: readonly DataFlowElement[],
): string {
  const across =
    crossed.length > 0
      ? ` across the trust ${crossed.length === 1 ? 'boundary' : 'boundaries'} ` +
        listed(crossed.map(({ name }) => name))
      : '';
  const what = [text?.trim(), protocol?.trim() && `(${protocol.trim()})`].filter(Boolean).join(' ');
  const said = `Flow from ${from} to ${to}${across}${what ? `: ${what}` : ''}`;
  return /[.!?]$/.test(said) ? said : `${said}.`;
}

/**
 * What the diagram shows: in one sentence how much is there, then one for each boundary with others
 * inside that says what lies in it, and one for each flow with the boundaries it crosses. A flow that
 * names an element that does not exist is not there.
 */
export function describeDataFlowDiagram(diagram: DataFlowDiagram): string {
  const { elements, flows } = diagram;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const drawn = flows.filter(({ from, to }) => byId.has(from) && byId.has(to));
  const numberOf = (type: DataFlowElementType) =>
    elements.filter((element) => element.type === type).length;
  const parts = [
    count(numberOf('external'), 'external entity', 'external entities'),
    count(numberOf('process'), 'process', 'processes'),
    count(numberOf('store'), 'data store'),
    count(drawn.length, 'flow'),
  ].filter(Boolean);
  const summary =
    sentence([listed(parts)], count(numberOf('boundary'), 'trust boundary', 'trust boundaries')) ??
    'An empty data flow diagram.';

  const { childrenOf } = nestingOf(inBoundaries(elements));
  const inside = elements.flatMap(({ id, name }) => {
    const children = childrenOf.get(id);
    return children ? [`In ${name}: ${listed(children.map((child) => child.name))}.`] : [];
  });
  const crossings = crossingsOf(diagram);
  const connections = drawn.map((flow) =>
    flowSentence(
      flow,
      byId.get(flow.from)!.name,
      byId.get(flow.to)!.name,
      crossings.get(flow.id) ?? [],
    ),
  );
  return [summary, ...inside, ...connections].join(' ').replace(/\s+/g, ' ').trim();
}
