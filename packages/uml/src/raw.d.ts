// The tests read files of `docs/` as text, which Vite offers without the APIs of Node.
declare module '*?raw' {
  const text: string;
  export default text;
}

// Vite's way to read all files of a folder.
interface ImportMeta {
  glob(
    pattern: string,
    options: { query: '?raw'; import: 'default'; eager: true },
  ): Record<string, string>;
}
