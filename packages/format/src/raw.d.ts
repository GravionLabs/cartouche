// A test reads a file of `docs/` as text, which Vite offers without the APIs of Node.
declare module '*?raw' {
  const text: string;
  export default text;
}
