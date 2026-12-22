// The tests read style sheets as text, which the Angular build offers with `with { loader: 'text' }`.
declare module '*.css' {
  const text: string;
  export default text;
}
