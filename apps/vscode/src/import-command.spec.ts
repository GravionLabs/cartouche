import { importCommands } from "./import-command";

/** A VS Code with these files, which notes what the command does. */
const vscode = vi.hoisted(() => {
  class Uri {
    readonly scheme: string = "file";
    constructor(readonly path: string) {}
    get fsPath() {
      return this.path;
    }
    static joinPath(base: Uri, name: string) {
      const path =
        name === ".."
          ? base.path.replace(/\/[^/]*$/, "")
          : `${base.path}/${name}`;
      return new Uri(path);
    }
    with({ scheme }: { scheme: string }) {
      return Object.assign(new Uri(this.path), { scheme });
    }
    toString() {
      return `${this.scheme}:${this.path}`;
    }
  }
  const files = new Map<string, string>();
  const registered = new Map<string, (...args: unknown[]) => Promise<void>>();
  const opened: { uri: Uri }[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const executed: string[] = [];
  /** What the next dialog and the next list answer, and what they were asked. */
  const dialog = {
    picked: undefined as Uri[] | undefined,
    asked: [] as unknown[],
  };
  const list = { choose: "", labels: [] as string[] };
  return {
    executed,
    dialog,
    list,
    files,
    registered,
    opened,
    errors,
    warnings,
    api: {
      Uri,
      Position: class {},
      WorkspaceEdit: class {
        insert() {}
      },
      Disposable: { from: () => ({ dispose: () => {} }) },
      commands: {
        registerCommand: (
          id: string,
          run: (...args: unknown[]) => Promise<void>,
        ) => void registered.set(id, run),
        executeCommand: async (id: string) => void executed.push(id),
      },
      window: {
        showOpenDialog: async (options: unknown) => {
          dialog.asked.push(options);
          return dialog.picked;
        },
        showQuickPick: async (items: { label: string }[]) => {
          list.labels = items.map(({ label }) => label);
          return items.find(({ label }) => label === list.choose);
        },
        showErrorMessage: async (message: string) => void errors.push(message),
        showWarningMessage: async (message: string) =>
          void warnings.push(message),
      },
      workspace: {
        workspaceFolders: [{ uri: new Uri("/work") }],
        textDocuments: opened,
        openTextDocument: async (uri: Uri) => void opened.push({ uri }),
        applyEdit: async () => true,
        fs: {
          readFile: async ({ path }: Uri) => {
            const text = files.get(path);
            if (text === undefined) throw new Error("not there");
            return new TextEncoder().encode(text);
          },
          stat: async ({ path }: Uri) => {
            if (!files.has(path)) throw new Error("not there");
          },
        },
      },
    },
  };
});
vi.mock("vscode", () => vscode.api);

/** Registers the commands anew, with nothing noted yet. */
const register = () => {
  vscode.files.clear();
  vscode.registered.clear();
  for (const noted of [
    vscode.opened,
    vscode.errors,
    vscode.warnings,
    vscode.executed,
  ]) {
    noted.splice(0);
  }
  vscode.dialog.asked.splice(0);
  vscode.dialog.picked = undefined;
  vscode.list.choose = "";
  const listed: string[] = [];
  importCommands({ ask: () => {} } as never, {
    list: (lines) => void listed.push(...lines),
    dispose: () => {},
  });
  return listed;
};

/** Puts two files of one format into the workspace and lets the next dialog pick them. */
const pick = (names: string[], content: string) => {
  vscode.dialog.picked = names.map(
    (name) => new vscode.api.Uri(`/work/${name}`),
  );
  for (const name of names) vscode.files.set(`/work/${name}`, content);
};

const opened = () => vscode.opened.map(({ uri }) => uri.toString());

const FORMATS = [
  {
    id: "mermaid",
    label: "Mermaid",
    extensions: ["mmd", "mermaid"],
    content: "erDiagram\n  A\n",
    names: ["a.mmd", "b.mermaid"],
    ending: ".er.yaml",
  },
  {
    id: "plantuml",
    label: "PlantUML",
    extensions: ["puml", "plantuml"],
    content: "@startuml\nclass A\n@enduml\n",
    names: ["a.puml", "b.plantuml"],
    ending: ".uml.yaml",
  },
  {
    id: "sql",
    label: "SQL",
    extensions: ["sql"],
    content: "CREATE TABLE a (id int);",
    names: ["a.sql", "b.sql"],
    ending: ".er.yaml",
  },
  {
    id: "dbml",
    label: "DBML",
    extensions: ["dbml"],
    content: "Table a {\n  id int\n}\n",
    names: ["a.dbml", "b.dbml"],
    ending: ".er.yaml",
  },
  {
    id: "compose",
    label: "Docker Compose",
    extensions: ["yaml", "yml"],
    content: "services:\n  web:\n    image: nginx\n",
    names: ["a-compose.yaml", "b-compose.yml"],
    ending: ".uml.yaml",
  },
];

const dialogFor = ({ label, extensions }: (typeof FORMATS)[number]) => ({
  canSelectMany: true,
  defaultUri: new vscode.api.Uri("/work"),
  filters: { [label]: extensions },
  openLabel: "Import",
  title: `Import ${label}`,
});

describe.each(FORMATS)("the Command Palette, $label", (format) => {
  const { id, label, content, names, ending } = format;
  const imported = names.map(
    (name) => `untitled:/work/${name.split(".")[0]}${ending}`,
  );

  it(`cartouche.import.${id} asks for files of this format and imports them`, async () => {
    register();
    pick(names, content);

    await vscode.registered.get(`cartouche.import.${id}`)!();

    expect(vscode.dialog.asked).toEqual([dialogFor(format)]);
    expect(vscode.errors).toEqual([]);
    expect(opened()).toEqual(imported);
  });

  it("cartouche.importDiagram does the same when this format is chosen", async () => {
    register();
    pick(names, content);
    vscode.list.choose = label;

    await vscode.registered.get("cartouche.importDiagram")!();

    expect(vscode.dialog.asked).toEqual([dialogFor(format)]);
    expect(vscode.errors).toEqual([]);
    expect(opened()).toEqual(imported);
  });
});

it("reads a picked file only as the format that was asked for", async () => {
  register();
  pick(["a.sql"], "CREATE TABLE a (id int);");

  await vscode.registered.get("cartouche.import.dbml")!();

  expect(vscode.errors).toEqual([
    '/work/a.sql: There is no DBML importer for "a.sql".',
  ]);
  expect(opened()).toEqual([]);
});

it("cartouche.importDiagram lists the formats and C#", async () => {
  register();

  await vscode.registered.get("cartouche.importDiagram")!();

  expect(vscode.list.labels).toEqual([
    ...FORMATS.map(({ label }) => label),
    "C#",
  ]);
  expect(vscode.dialog.asked).toEqual([]);
  expect(vscode.executed).toEqual([]);
});

it("cartouche.importDiagram runs the class diagram from code for C#", async () => {
  register();
  vscode.list.choose = "C#";

  await vscode.registered.get("cartouche.importDiagram")!();

  expect(vscode.executed).toEqual(["cartouche.classDiagramFromCode"]);
  expect(vscode.dialog.asked).toEqual([]);
});

it("imports each selected file, and the others when one fails", async () => {
  const listed = register();
  vscode.files.set("/work/shop.mmd", "erDiagram\n  A\n  style A fill:#f00\n");
  vscode.files.set("/work/bad.mmd", "classDiagram\n  class Order {\n");
  vscode.files.set("/work/shop.sql", "CREATE TABLE a (id int);");
  // A diagram of that name is there.
  vscode.files.set("/work/shop.er.yaml", "");
  const uris = ["bad.mmd", "gone.sql", "shop.mmd", "shop.sql"].map(
    (name) => new vscode.api.Uri(`/work/${name}`),
  );

  await vscode.registered.get("cartouche.importFile")!(uris[0], uris);

  expect(vscode.opened.map(({ uri }) => uri.toString())).toEqual([
    "untitled:/work/shop-2.er.yaml",
    "untitled:/work/shop-3.er.yaml",
  ]);
  expect(vscode.errors).toEqual([
    expect.stringMatching(/^\/work\/bad\.mmd:\d+:\d+: /),
    "Could not import /work/gone.sql: not there",
  ]);
  expect(listed).toEqual(["/work/shop.mmd: Styles are left out."]);
  expect(vscode.warnings).toEqual([
    'Importing gave 1 warning, listed in the output "Cartouche".',
  ]);
});
