// A large file of C# for the benchmarks, the same on every run.

/** The classes of one namespace. */
const PER_NAMESPACE = 10;

/**
 * The C# text of `count` classes in namespaces of ten, `Large.Part0` and so on. Every class has
 * 7 members: 4 properties and 3 methods, one of the properties typed by another class. The first
 * three classes of each namespace, except the very first, also derive from an earlier class, so
 * there are 1.3 relations per class. Nothing is random: the text is the same on every run.
 */
export function largeCSharp(count: number): string {
  const name = (index: number): string =>
    `Large.Part${Math.floor(index / PER_NAMESPACE)}.Item${index}`;
  const lines: string[] = [];
  for (let index = 0; index < count; index++) {
    if (index % PER_NAMESPACE === 0) {
      if (index > 0) lines.push('}');
      lines.push(`namespace Large.Part${index / PER_NAMESPACE}`, '{');
    }
    const base = index % PER_NAMESPACE < 3 && index > 0 ? ` : ${name(Math.floor(index / 2))}` : '';
    lines.push(
      `    public class Item${index}${base}`,
      '    {',
      '        public int Id { get; set; }',
      '        public string Code { get; set; }',
      '        public DateTime Created { get; set; }',
      `        public ${name((index * 7 + 1) % count)} Link { get; set; }`,
      '        public void Rename(string code) { }',
      '        public int Count(int top) => top;',
      '        public bool IsOpen() => true;',
      '    }',
    );
  }
  if (count > 0) lines.push('}');
  return `${lines.join('\n')}\n`;
}
