import { type Pictures, plainText } from './diagram';
import { pageDiagrams, type PageOptions, type Shown } from './page';

// The parts of the tree (mdast) and of the file (vfile) that the plugin uses, as types of its own: no
// declaration needs `@types/mdast` or `vfile`. `unified` takes the plugin only as long as a node of
// this type is a node of theirs, and the other way round.
interface Point {
  line: number;
  column: number;
  offset?: number | undefined;
}

export interface MarkdownNode {
  type: string;
  children?: MarkdownNode[];
  /** Of `code`: the first word behind the marks of a fence. */
  lang?: string | null;
  value?: string;
  /** Of `image` and `definition`. */
  url?: string;
  /** Of `imageReference` and `definition`. */
  identifier?: string;
  position?: { start: Point; end: Point } | undefined;
  data?: object | undefined;
}

export interface MarkdownFile {
  readonly path?: string;
}

export interface RemarkOptions extends PageOptions {
  /** The file of the page; `undefined` for a page without one. */
  page(file: MarkdownFile): string | undefined;
}

/** An element of HTML (hast). */
interface Element {
  readonly type: 'element';
  readonly tagName: string;
  readonly properties: Readonly<Record<string, string | readonly string[]>>;
  readonly children: readonly (Element | { readonly type: 'text'; readonly value: string })[];
}

/**
 * Draws the diagrams of a tree of remark, as `markdownIt` does those of markdown-it. What takes the
 * place of a node says in its `data` which element it becomes, and is no `html`: a pipeline that
 * drops raw HTML, or cannot hold it (MDX), keeps it.
 */
export function remark(
  options: RemarkOptions,
): (tree: MarkdownNode, file: MarkdownFile) => undefined {
  const diagrams = pageDiagrams(options);

  return (tree, file) => {
    const page = options.page(file);
    const addresses = definitions(tree);
    let fences = 0;

    const replacement = (node: MarkdownNode): MarkdownNode | undefined => {
      if (node.type === 'code' && diagrams.isFence(node.lang ?? '')) {
        // The tree leaves out the last line break of a fence, which ends a block of text in YAML.
        const shown = diagrams.fence(`${node.value ?? ''}\n`, ++fences, page);
        return become(node, 'div', {}, [span(shown)]);
      }
      let address: string | undefined;
      if (node.type === 'image') address = node.url;
      else if (node.type === 'imageReference') address = addresses.get(key(node));
      const shown = address === undefined ? undefined : diagrams.link(address, page);
      if (shown === undefined) return undefined;
      const { tagName, properties, children } = span(shown);
      return become(node, tagName, properties, children);
    };

    const walk = ({ children }: MarkdownNode): void => {
      children?.forEach((child, index) => {
        const other = replacement(child);
        if (other) children[index] = other;
        else walk(child);
      });
    };
    walk(tree);
  };
}

const key = ({ identifier = '' }: MarkdownNode): string => identifier.toUpperCase();

/** The addresses that the references of a page lead to, wherever they are defined; the first one counts. */
function definitions(tree: MarkdownNode): ReadonlyMap<string, string> {
  const addresses = new Map<string, string>();
  const collect = (node: MarkdownNode): void => {
    if (node.type === 'definition' && node.url !== undefined && !addresses.has(key(node))) {
      addresses.set(key(node), node.url);
    }
    node.children?.forEach(collect);
  };
  collect(tree);
  return addresses;
}

function become(
  { position }: MarkdownNode,
  hName: string,
  hProperties: Element['properties'],
  hChildren: Element['children'],
): MarkdownNode {
  return {
    type: 'cartoucheDiagram',
    data: { hName, hProperties, hChildren },
    ...(position !== undefined && { position }),
  };
}

function span(shown: Shown): Element {
  const element = (className: string[], children: Element['children']): Element => ({
    type: 'element',
    tagName: 'span',
    properties: { className },
    children,
  });
  return 'message' in shown
    ? element(
        ['cartouche-diagram', 'cartouche-diagram-error'],
        [{ type: 'text', value: shown.message }],
      )
    : element(['cartouche-diagram'], [picture('light', shown), picture('dark', shown)]);
}

const picture = (theme: 'light' | 'dark', pictures: Pictures): Element => ({
  type: 'element',
  tagName: 'img',
  properties: {
    className: [`cartouche-diagram-${theme}`],
    src: pictures[theme],
    alt: plainText(pictures.alternative),
  },
  children: [],
});
