import { flowchartKind, renderFlowchartPlantUml } from '@gravionlabs/cartouche-flowchart';
import { describe, expect, it } from 'vitest';
import { everything } from './testing-diagrams-export';
import { order } from './testing-diagrams-order';

/** The lines between the title and the end. */
const body = (written: string) => written.split('\n').slice(2, -2);

describe('renderFlowchartPlantUml', () => {
  it.each([
    ['order', order],
    ['everything', everything],
  ])('writes %s as the golden file', async (name, flowchart) => {
    await expect(renderFlowchartPlantUml(flowchart)).toMatchFileSnapshot(
      `__snapshots__/${name}.puml`,
    );
  });

  it('writes a plain element for every shape, groups, line styles, arrows and texts', () => {
    expect(body(renderFlowchartPlantUml(everything))).toEqual([
      "' description: What the writers know.",
      "' direction: right-left",
      'left to right direction',
      'rectangle "process" as n0',
      'hexagon "decision" as n1',
      'usecase "terminator" as n2',
      "' shape of n3 not shown: input-output",
      'rectangle "input-output" as n3',
      'database "database" as n4',
      "' shape of n5 not shown: subprocess",
      'rectangle "subprocess" as n5',
      'circle "circle" as n6',
      'package "outer" as n7 {',
      '  package "inner" as n8 {',
      '    rectangle "deep <U+0022>step<U+0022>" as n9',
      '  }',
      '}',
      'folder "empty" as n10',
      "' parent of n11 not shown: process",
      'rectangle "astray" as n11',
      "' parent of n12 not shown: gone",
      'rectangle "lost" as n12',
      'n0 --> n1 : solid end',
      'n0 <--> n1 : solid both',
      'n0 -- n1 : solid none',
      'n0 -[dotted]-> n1 : dotted end',
      'n0 <-[dotted]-> n1 : dotted both',
      'n0 -[dotted]- n1 : dotted none',
      'n0 -[bold]-> n1 : thick end',
      'n0 <-[bold]-> n1 : thick both',
      'n0 -[bold]- n1 : thick none',
      'n6 --> n7',
      'n7 --> n9 : in',
      'n7 --> n7',
      'n10 --> n10',
      "' line from circle to gone with away: unknown node",
    ]);
  });

  it('writes an empty group within a group as a folder', () => {
    const written = renderFlowchartPlantUml({
      ...flowchartKind.create('A'),
      nodes: [
        { id: 'a', type: 'group', text: 'outer' },
        { id: 'b', type: 'group', text: 'hollow', parent: 'a' },
      ],
    });
    expect(body(written)).toEqual(['package "outer" as n0 {', '  folder "hollow" as n1', '}']);
  });

  it('writes an empty flowchart', () => {
    expect(renderFlowchartPlantUml(flowchartKind.create('A'))).toBe(
      '@startuml\ntitle A\n@enduml\n',
    );
  });

  it('leaves out a text of only spaces', () => {
    const written = renderFlowchartPlantUml({
      ...flowchartKind.create('A'),
      nodes: [{ id: 'a', type: 'node', text: ' ' }],
      lines: [{ id: 'l', from: 'a', to: 'a', text: ' \n' }],
    });
    expect(body(written)).toEqual(['rectangle "<U+00A0>" as n0', 'n0 --> n0']);
  });

  it('is the content of the PlantUML exporter', async () => {
    const exporter = flowchartKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(order, { baseName: 'order' })).toEqual([
      { name: 'order.puml', mediaType: 'text/x-plantuml', content: renderFlowchartPlantUml(order) },
    ]);
  });
});
