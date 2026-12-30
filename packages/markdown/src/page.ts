// The diagrams of a page, for every reader of Markdown: which fence and which link is one, and what
// stands in its place. How that is written into the page is up to the plugin of the reader.
// The pattern of Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/markdown-saga.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import type { KindRegistry } from '@gravionlabs/cartouche-format';
import { drawDiagram, type Pictures, type Problem } from './diagram';
import { fenceLanguages } from './languages';

/** What a diagram without a picture does: a message in its place, or an error that ends the rendering. */
export type OnError = 'message' | 'throw';

/**
 * The text of the file that a link of a page names, or `undefined` when it cannot or must not be
 * read. `link` is the address without its query and fragment, decoded; `page` is the file of the
 * page, `undefined` for a page without one. `filesInside` is the reader for Node.
 */
export type PageFiles = (link: string, page: string | undefined) => string | undefined;

export interface PageOptions {
  /** The kinds that are drawn; the names of their files say which fences and links are diagrams. */
  readonly registry: KindRegistry;
  /** The only way to a linked file: it says which files may be read. */
  readonly files: PageFiles;
  /** What the places that it reads from are called in the message about a file that cannot be read: `the workspace`. */
  readonly place: string;
  /** Without it: `message`. */
  readonly onError?: OnError;
}

/** What stands in the place of a diagram: its pictures, or the text of a message, not escaped. */
export type Shown = Pictures | { readonly message: string };

/** The diagrams of pages; `page` is the file of one, `undefined` for a page without a file. */
export interface PageDiagrams {
  /** Whether a fence with this text behind its marks holds a diagram. */
  isFence(info: string): boolean;
  /** The diagram in a fence; `number` counts the diagram fences of the page, from 1. */
  fence(text: string, number: number, page: string | undefined): Shown;
  /** The diagram behind the address of an image; `undefined` when it leads to no diagram file. */
  link(address: string, page: string | undefined): Shown | undefined;
}

// A scheme has two characters at least, so that a drive of Windows is a path.
const REMOTE = /^([a-z][a-z0-9+.-]+:|\/\/)/i;
/** Far more than a page holds, so that no diagram of a page is drawn again. */
const CACHE_SIZE = 200;

export function pageDiagrams(options: PageOptions): PageDiagrams {
  const languages = fenceLanguages(options.registry);
  const isDiagramFile = (link: string) =>
    languages.some((language) => link.toLowerCase().endsWith(`.${language}.yaml`));

  // A preview renders again with every key typed; an unchanged diagram is not drawn again.
  const cache = new Map<string, Pictures | Problem>();
  const draw = (text: string): Pictures | Problem => {
    let drawn = cache.get(text);
    if (drawn === undefined) {
      drawn = drawDiagram(text, options.registry);
      if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
    } else {
      // The one used last is the last to go.
      cache.delete(text);
    }
    cache.set(text, drawn);
    return drawn;
  };

  /** `source` says which diagram of the page it is, for the error. */
  const show = (drawn: Pictures | Problem, source: string, page: string | undefined): Shown => {
    if (!('message' in drawn)) return drawn;
    if (options.onError === 'throw') throw pageError(drawn, source, page);
    const place = drawn.line === undefined ? '' : `, line ${drawn.line}`;
    return { message: `Diagram${place}: ${drawn.message}` };
  };

  return {
    isFence: (info) => languages.includes(info.trim().split(/\s+/)[0]!),
    fence: (text, number, page) => show(draw(text), `fence ${number}`, page),
    link: (address, page) => {
      const link = decode(address.split(/[?#]/)[0]!);
      if (!isDiagramFile(link) || REMOTE.test(link)) return undefined;
      const text = options.files(link, page);
      const drawn =
        text === undefined
          ? { message: `${link} cannot be read from ${options.place}.` }
          : draw(text);
      return show(drawn, `link ${link}`, page);
    },
  };
}

/** A `%` that begins no escape stands for itself: markdown-it has escaped it, remark has not. */
function decode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/%(?![\da-f]{2})/gi, '%25'));
  } catch {
    return text;
  }
}

/** The error for whoever builds the page; plain text, not escaped. */
function pageError({ message, line, cause }: Problem, source: string, page?: string): Error {
  const place = line === undefined ? '' : `, line ${line} of the diagram`;
  return new Error(`${page ?? 'Page without a file'}, diagram ${source}${place}: ${message}`, {
    cause,
  });
}
