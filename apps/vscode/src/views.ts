// Text and diagram: which of them opens first, and the commands between them.

import * as vscode from 'vscode';
import { opensAsText } from './default-view';
import { tabUri, targetUri } from './tabs';

export const VIEW_TYPE = 'cartouche.diagram';
/** The id of the text editor of VS Code. */
const TEXT = 'default';

/** How long a diagram that was asked for may take to appear. */
const ASKED_MS = 10_000;
/** How long after a text tab has gone a diagram counts as taking its place. */
const REPLACED_MS = 2_000;

export class Views implements vscode.Disposable {
  private readonly asked = new Map<string, number>();
  private readonly replaced = new Map<string, number>();
  private readonly subscription = vscode.window.tabGroups.onDidChangeTabs(({ closed }) => {
    for (const tab of closed) {
      if (tab.input instanceof vscode.TabInputText) {
        this.replaced.set(key(tab.input.uri, tab.group.viewColumn), Date.now());
      }
    }
  });

  dispose(): void {
    this.subscription.dispose();
  }

  /** The diagram of this file is wanted, whatever the setting says. */
  ask(uri: vscode.Uri): void {
    this.asked.set(uri.toString(), Date.now());
  }

  /** Opens a file as the setting says. */
  async open(uri: vscode.Uri): Promise<void> {
    const view = defaultView(uri) === 'text' ? TEXT : VIEW_TYPE;
    await vscode.commands.executeCommand('vscode.openWith', uri, view);
  }

  /** Shows a file as a diagram, whatever the setting says: in its tab, or else in a new one. */
  async showDiagram(uri: vscode.Uri): Promise<void> {
    const shown = vscode.window.tabGroups.all.find(({ tabs }) =>
      tabs.some(
        ({ input }) =>
          input instanceof vscode.TabInputCustom &&
          input.viewType === VIEW_TYPE &&
          input.uri.toString() === uri.toString(),
      ),
    );
    if (!shown) this.ask(uri);
    // No preview, which would take the place of the tab the user comes from if that is one.
    await vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE, {
      preview: false,
      ...(shown && { viewColumn: shown.viewColumn }),
    });
  }

  /**
   * VS Code is about to show a diagram. Opened by VS Code itself it gives way to the text if the
   * setting says so; switched to from the text it stays. Resolves to whether it gave way.
   */
  giveWay(document: vscode.TextDocument, panel: vscode.WebviewPanel): boolean {
    const { uri } = document;
    const column = panel.viewColumn;
    const asked = this.asked.get(uri.toString());
    this.asked.delete(uri.toString());
    const gone = this.replaced.get(key(uri, column));
    const text = opensAsText({
      view: defaultView(uri),
      asked: asked !== undefined && Date.now() - asked < ASKED_MS,
      fromText: (gone !== undefined && Date.now() - gone < REPLACED_MS) || showsText(uri, column),
      unsaved: document.isDirty,
    });
    if (!text) return false;
    // Not while VS Code waits for this editor.
    const replace = async () => {
      await vscode.commands.executeCommand('vscode.openWith', uri, TEXT, column);
      panel.dispose();
    };
    setTimeout(() => void replace().catch((error: unknown) => console.warn(error)));
    return true;
  }

  /** The commands that switch, and those that open one beside the other. */
  register(): vscode.Disposable[] {
    const switchTo = (view: string) => async (arg: unknown) => {
      const uri = targetUri(arg);
      if (!uri) return;
      if (view === VIEW_TYPE) this.ask(uri);
      const active = tabUri(vscode.window.tabGroups.activeTabGroup.activeTab);
      // In place, as "Reopen Editor With" does; a file that is not shown is opened.
      if (active?.toString() === uri.toString()) {
        await vscode.commands.executeCommand('reopenActiveEditorWith', view);
      } else {
        await vscode.commands.executeCommand('vscode.openWith', uri, view);
      }
    };
    const beside = (view: string) => async (arg: unknown) => {
      const uri = targetUri(arg);
      if (!uri) return;
      if (view === VIEW_TYPE) this.ask(uri);
      await vscode.commands.executeCommand('vscode.openWith', uri, view, vscode.ViewColumn.Beside);
    };
    return [
      vscode.commands.registerCommand('cartouche.showText', switchTo(TEXT)),
      vscode.commands.registerCommand('cartouche.showDiagram', switchTo(VIEW_TYPE)),
      vscode.commands.registerCommand('cartouche.openTextToSide', beside(TEXT)),
      vscode.commands.registerCommand('cartouche.openDiagramToSide', beside(VIEW_TYPE)),
    ];
  }
}

function defaultView(uri: vscode.Uri): string {
  return vscode.workspace.getConfiguration('cartouche', uri).get('defaultView', 'diagram');
}

const key = (uri: vscode.Uri, column: vscode.ViewColumn | undefined) =>
  `${column} ${uri.toString()}`;

function showsText(uri: vscode.Uri, column: vscode.ViewColumn | undefined): boolean {
  return vscode.window.tabGroups.all.some(
    (group) =>
      group.viewColumn === column &&
      group.tabs.some(
        ({ input }) =>
          input instanceof vscode.TabInputText && input.uri.toString() === uri.toString(),
      ),
  );
}
