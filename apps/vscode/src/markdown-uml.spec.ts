import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { filesInside } from '@gravionlabs/cartouche-markdown';
import { classDiagramKind, sequenceDiagramKind } from '@gravionlabs/cartouche-uml';
import MarkdownIt from 'markdown-it';
import { type MarkdownIt as PreviewMarkdownIt, umlPlugin } from './markdown-uml';

const CLASSES = `kind: class-diagram
version: 1
name: Orders
classes:
  - id: a
    name: Order
`;

const SEQUENCE = `kind: sequence-diagram
version: 1
name: Sign in
participants:
  - id: u
    name: User
    kind: actor
`;

const STATES = `kind: state-diagram
version: 1
name: Door
states:
  - id: closed
    name: Closed
`;

const ACTIVITY = `kind: activity-diagram
version: 1
name: Parcel
nodes:
  - id: pack
    name: Pack goods
`;

const COMPONENTS = `kind: component-diagram
version: 1
name: Shop
elements:
  - id: cart
    name: Cart
`;

const USE_CASES = `kind: use-case-diagram
version: 1
name: Shop
elements:
  - id: pay
    name: Pay
`;

const DEPLOYMENT = `kind: deployment-diagram
version: 1
name: Shop
elements:
  - id: server
    name: Server
`;

let base: string;
let workspace: string;
let outside: string;

const write = (file: string, text: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'cartouche-markdown-'));
  workspace = join(base, 'workspace');
  outside = join(base, 'outside');
  mkdirSync(join(workspace, 'docs'), { recursive: true });
  mkdirSync(outside);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(base, { recursive: true, force: true });
});

const engine = (folders = () => [workspace]) => {
  const md = new MarkdownIt() as unknown as PreviewMarkdownIt;
  return umlPlugin(md, { files: filesInside(folders) });
};
const env = () => ({
  currentDocument: { scheme: 'file', fsPath: join(workspace, 'docs', 'page.md') },
});
const render = (text: string, md = engine()) => md.render(text, env());
const fence = (diagram: string) => '```uml\n' + diagram + '```\n';

/** The drawings of a page, decoded. */
const drawings = (html: string) =>
  [...html.matchAll(/src="data:image\/svg\+xml;base64,([^"]+)"/g)].map(([, data]) =>
    Buffer.from(data!, 'base64').toString('utf8'),
  );

describe('a fence', () => {
  it.each([CLASSES, SEQUENCE, STATES, ACTIVITY, COMPONENTS, USE_CASES, DEPLOYMENT])(
    'is drawn for light and for dark themes',
    (diagram) => {
      const html = render('Before\n\n' + fence(diagram) + '\nAfter\n');

      expect(html).toContain('<p>Before</p>');
      expect(html).toContain('<p>After</p>');
      expect(html).toContain('class="cartouche-diagram-light"');
      expect(html).toContain('class="cartouche-diagram-dark"');
      const [light, dark] = drawings(html);
      expect(light).toContain('<svg');
      expect(dark).toContain('<svg');
      expect(dark).not.toBe(light);
    },
  );

  it('has its name and what is in it as the alternative text', () => {
    expect(render(fence(CLASSES))).toContain('alt="Orders. 1 class."');
  });

  it('leaves other code blocks as they are', () => {
    const html = render('```yaml\nkind: class-diagram\n```\n');

    expect(html).toContain('language-yaml');
    expect(html).not.toContain('cartouche-diagram');
  });
});

describe('an image link', () => {
  it.each([
    ['next to the page', 'a.uml.yaml', 'docs/a.uml.yaml'],
    ['above the page', '../a.uml.yaml', 'a.uml.yaml'],
    ['from the workspace folder', '/models/a.uml.yaml', 'models/a.uml.yaml'],
    ['with spaces', 'my%20model.uml.yaml', 'docs/my model.uml.yaml'],
    ['with a fragment', 'a.uml.yaml?x#y', 'docs/a.uml.yaml'],
  ])('%s is drawn', (_, link, file) => {
    write(join(workspace, file), CLASSES);

    expect(drawings(render(`![model](${link})`))).toHaveLength(2);
  });

  it('is seen from the workspace folder for a page without a file', () => {
    write(join(workspace, 'a.uml.yaml'), CLASSES);

    expect(drawings(engine().render('![m](a.uml.yaml)', {}))).toHaveLength(2);
  });

  it('draws an entity-relationship diagram of a fence and of a linked file', () => {
    const shop =
      'kind: er-diagram\nversion: 1\nname: Shop\nentities:\n  - id: a\n    name: Order\n';
    write(join(workspace, 'docs', 'a.er.yaml'), shop);

    expect(drawings(render('```er\n' + shop + '```\n'))).toHaveLength(2);
    expect(drawings(render('![m](a.er.yaml)'))).toHaveLength(2);
  });

  it('draws a C4 diagram of a fence and of a linked file', () => {
    const shop =
      'kind: c4-diagram\nversion: 1\nname: Shop\nelements:\n  - id: a\n    name: Order\n';
    write(join(workspace, 'docs', 'a.c4.yaml'), shop);

    expect(drawings(render('```c4\n' + shop + '```\n'))).toHaveLength(2);
    expect(drawings(render('![m](a.c4.yaml)'))).toHaveLength(2);
  });

  it('draws a mind map of a fence and of a linked file', () => {
    const map = 'kind: mindmap\nversion: 1\nname: Plan\nroot:\n  id: a\n  text: Plan\n';
    write(join(workspace, 'docs', 'a.mindmap.yaml'), map);

    expect(drawings(render('```mindmap\n' + map + '```\n'))).toHaveLength(2);
    expect(drawings(render('![m](a.mindmap.yaml)'))).toHaveLength(2);
  });

  it('draws a flowchart of a fence and of a linked file', () => {
    const flow = 'kind: flowchart\nversion: 1\nname: Plan\nnodes:\n  - { id: a, text: Start }\n';
    write(join(workspace, 'docs', 'a.flow.yaml'), flow);

    expect(drawings(render('```flow\n' + flow + '```\n'))).toHaveLength(2);
    expect(drawings(render('![f](a.flow.yaml)'))).toHaveLength(2);
  });

  it('draws a data flow diagram of a fence and of a linked file', () => {
    const flow =
      'kind: data-flow-diagram\nversion: 1\nname: Shop\nelements:\n  - { id: a, name: Order }\n';
    write(join(workspace, 'docs', 'a.dfd.yaml'), flow);

    expect(drawings(render('```dfd\n' + flow + '```\n'))).toHaveLength(2);
    expect(drawings(render('![d](a.dfd.yaml)'))).toHaveLength(2);
  });

  it.each(['a.uml.yaml', '/docs/a.uml.yaml'])(
    'whose src VS Code has rewritten is drawn: %s',
    (link) => {
      write(join(workspace, 'docs', 'a.uml.yaml'), CLASSES);
      const md = engine();
      // As the preview does: its rule runs before the one of the plugin.
      const image = md.renderer.rules['image']!;
      md.renderer.rules['image'] = (tokens, index, opts, env, self) => {
        const token = tokens[index]!;
        const src = token.attrGet('src')!;
        token.attrSet('src', `https://file+.vscode-resource.vscode-cdn.net${workspace}/${src}`);
        token.attrSet('data-src', src);
        return image(tokens, index, opts, env, self);
      };

      expect(drawings(render(`![model](${link})`, md))).toHaveLength(2);
    },
  );

  it('of anything else is left alone', () => {
    const html = render('![a](a.png) ![b](https://example.com/b.uml.yaml)');

    expect(html).toContain('src="a.png"');
    expect(html).toContain('src="https://example.com/b.uml.yaml"');
    expect(html).not.toContain('cartouche-diagram');
  });

  it('shows the saved file anew', () => {
    const file = join(workspace, 'docs', 'a.uml.yaml');
    const md = engine();
    write(file, CLASSES);
    expect(render('![m](a.uml.yaml)', md)).toContain('alt="Orders.');

    write(file, CLASSES.replace('Orders', 'Sales'));
    expect(render('![m](a.uml.yaml)', md)).toContain('alt="Sales.');
  });
});

describe('only files of the workspace are read', () => {
  // Nothing but the message: no picture and nothing of the file.
  const REFUSED =
    /^<p><span class="cartouche-diagram cartouche-diagram-error">Diagram: [^<]* cannot be read from the workspace\.<\/span><\/p>\n$/;

  beforeEach(() => write(join(outside, 'secret.uml.yaml'), CLASSES));

  it.each([
    '../../outside/secret.uml.yaml',
    '%2e%2e/%2e%2e/outside/secret.uml.yaml',
    '/../outside/secret.uml.yaml',
    'x/../../../outside/secret.uml.yaml',
  ])('not %s', (link) => expect(render(`![m](${link})`)).toMatch(REFUSED));

  it('not by an absolute path', () => {
    expect(render(`![m](${join(outside, 'secret.uml.yaml')})`)).toMatch(REFUSED);
  });

  it('not through a link to a file or to a folder', () => {
    symlinkSync(join(outside, 'secret.uml.yaml'), join(workspace, 'docs', 'a.uml.yaml'));
    symlinkSync(outside, join(workspace, 'docs', 'there'), 'junction');

    expect(render('![m](a.uml.yaml)')).toMatch(REFUSED);
    expect(render('![m](there/secret.uml.yaml)')).toMatch(REFUSED);
  });

  it('not without a workspace', () => {
    write(join(workspace, 'docs', 'a.uml.yaml'), CLASSES);

    expect(
      render(
        '![m](a.uml.yaml)',
        engine(() => []),
      ),
    ).toMatch(REFUSED);
  });

  it('but through a link that stays inside, and in a workspace that is a link', () => {
    write(join(workspace, 'models', 'a.uml.yaml'), CLASSES);
    symlinkSync(join(workspace, 'models', 'a.uml.yaml'), join(workspace, 'docs', 'a.uml.yaml'));
    expect(drawings(render('![m](a.uml.yaml)'))).toHaveLength(2);

    const link = join(base, 'linked');
    symlinkSync(workspace, link, 'junction');
    const html = engine(() => [link]).render('![m](models/a.uml.yaml)', {});
    expect(drawings(html)).toHaveLength(2);
  });

  it('not a folder', () => {
    mkdirSync(join(workspace, 'docs', 'a.uml.yaml'));

    expect(render('![m](a.uml.yaml)')).toMatch(REFUSED);
  });
});

describe('an error', () => {
  it('of the syntax is said with its line, and the rest of the page is drawn', () => {
    const html = render(fence('kind: class-diagram\nname: [\n') + '\nAfter\n');

    expect(html).toMatch(/Diagram, line \d+: Not valid YAML/);
    expect(html).not.toMatch(/column \d+/);
    expect(html).toContain('<p>After</p>');
    expect(html).not.toContain('<img');
  });

  it('of a value is said with the line of the value', () => {
    write(join(workspace, 'docs', 'a.uml.yaml'), CLASSES + '    color: mauve\n');

    expect(render('![m](a.uml.yaml)')).toContain('Diagram, line 7: classes[0].color');
  });

  it('of an unknown kind is short', () => {
    const html = render(fence(`kind: ${'x'.repeat(1000)}\n`));

    expect(html).toContain('Diagram, line 1: Unknown kind');
    expect(html.length).toBeLessThan(400);
  });
});

describe('text of a diagram', () => {
  const HOSTILE = `"><script>alert(1)</script><img src=https://evil.example/x onerror=alert(1)>`;
  const hostile = (value: string) => `kind: class-diagram
version: 1
name: ${JSON.stringify(value)}
description: ${JSON.stringify(`]]> ${value}`)}
classes:
  - id: a
    name: ${JSON.stringify(value)}
`;

  /** The elements of the page that are not the plugin's own, without any handler. */
  const foreignElements = (html: string) =>
    [...html.matchAll(/<[^>]*>/g)]
      .map(([tag]) => tag)
      .filter(
        (tag) =>
          !/^<(\/?(div|span|p)\b[^<]*|img class="cartouche-diagram-(light|dark)" src="data:image\/svg\+xml;base64,[\w+/=]*" alt="[^"<>]*")>$/.test(
            tag,
          ),
      );

  it('is escaped on the page and in the picture', () => {
    const html = render(fence(hostile(HOSTILE)));

    expect(foreignElements(html)).toEqual([]);
    const pictures = drawings(html);
    expect(pictures).toHaveLength(2);
    for (const svg of pictures) {
      expect(svg).not.toMatch(/<(script|img|image|foreignObject|a|use|style)\b/);
      // Nothing that would load: no address in an attribute of an element.
      expect(svg).not.toMatch(/<[^>]*\s(href|src|on\w+)=/);
      expect(svg).toContain('&lt;script&gt;');
    }
  });

  it.each([
    `kind: ${JSON.stringify(HOSTILE)}\n`,
    `kind: class-diagram\nversion: 1\nname: a\n${JSON.stringify(HOSTILE)}: 1\n`,
    `name: [${HOSTILE}\n`,
  ])('is escaped in a message', (diagram) => {
    const html = render(fence(diagram));

    expect(html).toContain('cartouche-diagram-error');
    expect(foreignElements(html)).toEqual([]);
  });

  it('is escaped in the message about a link', () => {
    expect(foreignElements(render('![m](%3Cscript%3E.uml.yaml)'))).toEqual([]);
  });
});

describe('a page with 20 diagrams', () => {
  it('draws an unchanged diagram only once', () => {
    const classes = vi.spyOn(classDiagramKind, 'svg');
    const sequences = vi.spyOn(sequenceDiagramKind, 'svg');
    const page = Array.from({ length: 20 }, (_, i) =>
      fence(CLASSES.replace('Orders', `Orders ${i}`)),
    ).join('\n');
    const md = engine();

    const first = render(page, md);
    // Light and dark.
    expect(classes).toHaveBeenCalledTimes(40);
    expect(render(page, md)).toBe(first);
    expect(classes).toHaveBeenCalledTimes(40);

    render(page + fence(SEQUENCE), md);
    expect(classes).toHaveBeenCalledTimes(40);
    expect(sequences).toHaveBeenCalledTimes(2);
  });
});
