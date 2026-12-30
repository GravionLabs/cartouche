import { dataFlowDiagramKind, renderDataFlowDiagramPlantUml } from '@gravionlabs/cartouche-dfd';
import { describe, expect, it } from 'vitest';
import { AWKWARD, diagram, filledWith, nested } from './testing-diagrams-export';

/** The lines between the title and the end. */
const body = (written: string) => written.split('\n').slice(2, -2);

/** Text as PlantUML takes it: no sign that could leave its place, except within a code. */
const TEXT = String.raw`(?:[^<>"'\\~\[\]{}%$@#&|\n]|<U\+[0-9A-F]{4}>)+`;
const LINE = new RegExp(
  [
    String.raw`^ *' .*$`,
    String.raw`^ *(?:rectangle|component|database) "${TEXT}" as n\d <<[a-z ]+>>(?: \{)?$`,
    String.raw`^ *\}$`,
    String.raw`^n\d (?:-->|-\[thickness=3\]->) n\d(?: : (?:<U\+005B>${TEXT}<U\+005D>|${TEXT}(?:\\n\[${TEXT}\])?))?$`,
  ].join('|'),
  'u',
);

describe('renderDataFlowDiagramPlantUml', () => {
  it('writes each type, nested blocks and thick lines for crossing flows', () => {
    expect(renderDataFlowDiagramPlantUml(nested)).toBe(`@startuml
title Shop
' description: Sells goods.
left to right direction
rectangle "Customer" as n0 <<external entity>>
rectangle "Cloud" as n1 <<trust boundary>> {
  ' description of n2: Serves pages.
  component "Web" as n2 <<process>>
  rectangle "Data zone" as n3 <<trust boundary>> {
    database "Orders" as n4 <<data store>>
    component "Report" as n5 <<process>>
  }
}
n0 -[thickness=3]-> n2 : cart\\n[HTTPS]
n2 -[thickness=3]-> n4 : order
n4 --> n5
n5 -[thickness=3]-> n0 : <U+005B>SMTP<U+005D>
@enduml
`);
  });

  it('writes an empty diagram', () => {
    expect(renderDataFlowDiagramPlantUml(diagram([]))).toBe('@startuml\ntitle A\n@enduml\n');
  });

  it('keeps what it cannot show as comments', () => {
    const written = renderDataFlowDiagramPlantUml({
      ...diagram(
        [
          { id: 'p', type: 'process', name: 'P' },
          { id: 'q', type: 'process', name: 'Q', parent: 'p' },
        ],
        [{ id: 'f', from: 'p', to: 'gone', text: 'x', protocol: 'y' }],
      ),
      direction: 'bottom-top',
    });
    expect(body(written)).toEqual([
      "' direction: bottom-top",
      'top to bottom direction',
      'component "P" as n0 <<process>>',
      "' parent of n1 not shown: p",
      'component "Q" as n1 <<process>>',
      "' flow from p to gone with x [y]: unknown element",
    ]);
  });

  it.each(AWKWARD)('keeps the text %j in its place', (value) => {
    const written = renderDataFlowDiagramPlantUml(filledWith(value));
    const lines = body(written);
    expect(lines.filter((line) => !LINE.test(line))).toEqual([]);
    expect(lines.filter((line) => /^n\d /.test(line))).toHaveLength(2);
    expect(written.match(/^@enduml$/gm)).toHaveLength(1);
  });

  it('is the content of the PlantUML exporter', async () => {
    const exporter = dataFlowDiagramKind.exporters.find((e) => e.id === 'plantuml');
    expect(await exporter?.export(nested, { baseName: 'shop' })).toEqual([
      {
        name: 'shop.puml',
        mediaType: 'text/x-plantuml',
        content: renderDataFlowDiagramPlantUml(nested),
      },
    ]);
  });
});
