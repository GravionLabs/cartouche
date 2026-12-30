// The samples are read as text, which the Angular build offers with `with { loader: 'text' }`.
declare module '*.uml.yaml' {
  const text: string;
  export default text;
}
declare module '*.c4.yaml' {
  const text: string;
  export default text;
}
declare module '*.mindmap.yaml' {
  const text: string;
  export default text;
}
declare module '*.er.yaml' {
  const text: string;
  export default text;
}
declare module '*.flow.yaml' {
  const text: string;
  export default text;
}
declare module '*.dfd.yaml' {
  const text: string;
  export default text;
}
