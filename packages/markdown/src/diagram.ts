// The pattern of Ariadne (https://github.com/GravionLabs/ariadne): apps/vscode/src/markdown-saga.ts at
// commit 58d8016414153d1d95d87b334252690f5e75b6d6.

import {
  DiagramFormatError,
  type KindRegistry,
  locatePath,
  openDocument,
} from '@gravionlabs/cartouche-format';

const MAX_MESSAGE = 200;

/** A diagram as two pictures. */
export interface Pictures {
  /** The picture for light themes, as a `data:` URI. */
  readonly light: string;
  /** The one for dark themes. */
  readonly dark: string;
  /** The name and what is in the diagram, already escaped for an attribute of HTML. */
  readonly alternative: string;
}

/** Why there is no picture; plain text, not escaped. */
export interface Problem {
  readonly message: string;
  /** The line of the diagram it is about. */
  readonly line?: number;
  /** What was thrown, when the message does not say it. */
  readonly cause?: unknown;
}

/** Draws the YAML text of a diagram, whose `kind` says which one of the registry it is. */
export function drawDiagram(text: string, registry: KindRegistry): Pictures | Problem {
  try {
    const { kind, model } = openDocument(text, registry);
    const light = kind.svg(model, { theme: 'light' });
    const dark = kind.svg(model, { theme: 'dark' });
    return { light: dataUri(light), dark: dataUri(dark), alternative: alternative(light) };
  } catch (error) {
    return problem(text, error);
  }
}

function dataUri(svg: string): string {
  return `data:image/svg+xml;base64,${base64(new TextEncoder().encode(svg))}`;
}

/** As `Buffer` writes it, which a browser does not have. */
function base64(bytes: Uint8Array): string {
  // In pieces: a call takes only so many arguments.
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

/** The name and the description of a drawing, which are escaped in it as an attribute needs them. */
function alternative(svg: string): string {
  const part = (tag: string) =>
    new RegExp(`<${tag} [^>]*>([^<]*)</${tag}>`).exec(svg)?.[1]?.trim() ?? '';
  return [part('title'), part('desc')].filter(Boolean).join('. ');
}

const CHARACTERS: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

/** The text that {@link Pictures.alternative} holds escaped, for a page that is not written as HTML. */
export function plainText(escaped: string): string {
  return escaped.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => CHARACTERS[entity]!);
}

/** The first line of what is wrong, cut short, with the line of the diagram it is about. */
function problem(text: string, error: unknown): Problem {
  if (!(error instanceof DiagramFormatError)) {
    return { message: 'it could not be drawn.', cause: error };
  }
  const line = error.range?.line ?? locatePath(text, error.path)?.line;
  // A syntax error names its place itself; it is said once, in front.
  const message = error.message.split('\n')[0]!.replace(/ at line \d+, column \d+$/, '');
  const short = message.length > MAX_MESSAGE ? `${message.slice(0, MAX_MESSAGE)}…` : message;
  return { message: short, ...(line !== undefined && { line }) };
}
