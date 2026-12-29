// Which subgraph a node of Mermaid's flowcharts lies in. A mention is enough to lie in one, the
// subgraph that ends first keeps a node that several mention, and a second subgraph of the same name
// adds to the first.

import { type RawText, type TextCursor } from './mermaid-text';

export interface Subgraph {
  /** Its name; one without a name gets it at its end. */
  key?: string;
  readonly title?: RawText;
  /** Where it starts in the text. */
  readonly at: number;
  /** The names of the nodes and subgraphs mentioned in it. */
  readonly members: Set<string>;
}

/** The layout and the exporters go into groups in groups one call per level. */
const MAX_NESTING = 100;

export class Subgraphs {
  /** Those that ended, in this order. */
  private readonly closed = new Map<string, Subgraph>();
  private readonly open: Subgraph[] = [];
  private readonly owned = new Set<string>();
  private count = 0;

  constructor(private readonly cursor: TextCursor) {}

  get(key: string): Subgraph | undefined {
    return this.closed.get(key);
  }

  start(subgraph: Subgraph): void {
    this.open.push(subgraph);
  }

  /** The node is mentioned in the innermost open subgraph. */
  mention(key: string): void {
    this.open.at(-1)?.members.add(key);
  }

  /** The innermost open subgraph ends; `false` when none is open. */
  end(): boolean {
    const subgraph = this.open.pop();
    if (!subgraph) return false;
    const key = (subgraph.key ??= `subGraph${this.count}`);
    this.count += 1;
    const members = [...subgraph.members].filter((member) => !this.owned.has(member));
    subgraph.members.clear();
    const kept = this.closed.get(key) ?? subgraph;
    this.closed.set(key, kept);
    for (const member of members) {
      if (member === key) continue;
      this.owned.add(member);
      kept.members.add(member);
    }
    this.mention(key);
    return true;
  }

  /** The innermost subgraph that did not end. */
  unclosed(): Subgraph | undefined {
    return this.open.at(-1);
  }

  /** The subgraph each node or subgraph lies in, without circles. */
  parents(): ReadonlyMap<string, string> {
    const parents = new Map<string, string>();
    /** Whether `key` is `inner` or something around it. */
    const holds = (key: string, inner: Subgraph): boolean => {
      let at = inner.key;
      for (let level = 0; at !== undefined; level++) {
        if (at === key) return true;
        if (level > MAX_NESTING) this.tooDeep(inner);
        at = parents.get(at);
      }
      return false;
    };
    for (const subgraph of [...this.closed.values()].reverse()) {
      for (const member of subgraph.members) {
        if (this.closed.has(member) && holds(member, subgraph)) continue;
        parents.set(member, subgraph.key!);
      }
    }
    // Now all of them are known, also those around one that had none before.
    for (const subgraph of this.closed.values()) {
      let level = 0;
      for (let at = subgraph.key; at !== undefined; at = parents.get(at)) {
        if (++level > MAX_NESTING) this.tooDeep(subgraph);
      }
    }
    return parents;
  }

  private tooDeep({ at }: Subgraph): never {
    this.cursor.fail(`Subgraphs are nested more than ${MAX_NESTING} levels deep`, at);
  }
}
