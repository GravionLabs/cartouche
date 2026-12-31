import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  outputBinding,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import {
  CanvasControls,
  DockedSourcePanel,
  DocumentMessages,
  DocumentRegistry,
  ErrorBanner,
  ExportAction,
  FileActions,
  HOST,
  Icon,
  InspectorPanel,
  LazyPart,
  MenuCommands,
  SETTINGS_TAB_ID,
  Theme,
  ViewActions,
  ZOOM_LIMITS,
} from '@gravionlabs/cartouche-editor';
import {
  HxActivityBar,
  type HxActivityBarItem,
  HxAppShell,
  HxAppToolbar,
  HxStatusBar,
  HxStatusUpdate,
  HxStatusVersion,
  HxStatusZoom,
} from '@gravionlabs/helix-app/workbench';
import { HxPaletteButton } from '@gravionlabs/helix-app';
import { hxShortcut } from '@gravionlabs/helix-ui';
import { COMMAND_PALETTE } from './command-palette-loader';
import { DEMO_NOTICE } from './demo/demo-notice-token';
import { DiagramsView } from './diagrams-view';
import { Explorer } from './explorer/explorer';
import { APP_VERSION } from './host/app-version';
import { BrowserHost } from './host/browser-host';
import { DESKTOP_UPDATES } from './host/updates-offered';
import { QUESTION_DIALOG } from './host/question-dialog-loader';
import { NoticeToasts } from './notice-toasts';
import { type RightPanel, RightPanelState } from './right-panel-state';
import { SIDEBAR_MIN_WIDTH, SidebarState } from './sidebar-state';
import { ThemeMenu } from './theme-menu';
import { windowTitle } from './window-title';

/** A magnifying glass, from Material Icons (Apache 2.0). */
const SEARCH_ICON =
  'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z';

/** A side panel, from Material Icons (Apache 2.0): "view_sidebar". */
const INSPECTOR_ICON = 'M16 20h6v-7h-6v7zm0-16v7h6V4h-6zM2 20h12V4H2v16z';

/** Angle brackets, from Material Icons (Apache 2.0): "code". */
const SOURCE_ICON =
  'M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z';

/** A folder of diagrams, from Material Icons (Apache 2.0). */
const DIAGRAMS_ICON =
  'M20 6h-8l-2-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6 10H6v-2h8v2zm4-4H6v-2h12v2z';

/** A tree, from Material Icons (Apache 2.0): "account_tree". */
const EXPLORER_ICON = 'M22 11V3h-7v3H9V3H2v8h7V8h2v10h4v3h7v-8h-7v3h-2V8h2v3z';

/** A gear, from Material Icons (Apache 2.0): "settings". */
const SETTINGS_ICON =
  'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z';

@Component({
  selector: 'app-root',
  imports: [
    DiagramsView,
    DockedSourcePanel,
    DocumentMessages,
    ErrorBanner,
    ExportAction,
    FileActions,
    HxActivityBar,
    HxAppShell,
    HxAppToolbar,
    HxPaletteButton,
    HxStatusBar,
    HxStatusUpdate,
    HxStatusVersion,
    HxStatusZoom,
    Icon,
    InspectorPanel,
    LazyPart,
    NgComponentOutlet,
    NoticeToasts,
    RouterOutlet,
    ThemeMenu,
    ViewActions,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: {
    '(window:resize)': 'sidebar.measure(); rightPanel.measure()',
    '(window:focus)': 'explorer.refresh()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  /** Applies the remembered theme at the start. */
  protected readonly theme = inject(Theme);
  private readonly host = inject(BrowserHost);
  protected readonly demoNotice = inject(DEMO_NOTICE);

  /** From the first question on; the dialog stays, so that closing it gives the focus back. */
  protected readonly asked = linkedSignal<boolean, boolean>({
    source: () => this.host.asked() !== null,
    computation: (asked, before) => asked || (before?.value ?? false),
  });
  protected readonly questionDialog = inject(QUESTION_DIALOG);

  private readonly registry = inject(DocumentRegistry);
  protected readonly active = this.registry.active;

  protected readonly sidebar = inject(SidebarState);
  protected readonly sidebarMinWidth = SIDEBAR_MIN_WIDTH;
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly diagramsIcon = viewChild.required<TemplateRef<unknown>>('diagramsIcon');
  protected readonly explorer = inject(Explorer);
  private readonly explorerIcon = viewChild.required<TemplateRef<unknown>>('explorerIcon');
  protected readonly explorerPath = EXPLORER_ICON;
  /** The view of the sidebar. */
  protected readonly view = signal<string | null>('diagrams');
  /** From the first time the explorer is shown on; it stays, with its folders open or closed. */
  protected readonly explorerWanted = linkedSignal<boolean, boolean>({
    source: () => this.view() === 'explorer',
    computation: (shown, before) => shown || (before?.value ?? false),
  });
  protected readonly loadExplorer = () =>
    import('./explorer/explorer-view').then((m) => m.ExplorerView);
  protected readonly explorerBindings = [outputBinding('chosen', () => this.chosen())];
  protected readonly views = computed<readonly HxActivityBarItem[]>(() => [
    { id: 'diagrams', label: 'Diagrams', icon: this.diagramsIcon(), position: 'top' },
    ...(this.explorer.available
      ? [
          {
            id: 'explorer',
            label: 'Explorer',
            icon: this.explorerIcon(),
            position: 'top' as const,
          },
        ]
      : []),
    {
      id: SETTINGS_TAB_ID,
      label: 'Settings',
      icon: this.settingsIcon(),
      position: 'bottom',
      kind: 'action',
    },
  ]);
  private readonly settingsIcon = viewChild.required<TemplateRef<unknown>>('settingsIcon');
  protected readonly settingsPath = SETTINGS_ICON;

  protected readonly rightPanel = inject(RightPanelState);
  private readonly inspectorIcon = viewChild.required<TemplateRef<unknown>>('inspectorIcon');
  protected readonly panels = computed<readonly HxActivityBarItem[]>(() => [
    { id: 'inspector', label: 'Inspector', icon: this.inspectorIcon(), position: 'top' },
    { id: 'source', label: 'Source', icon: this.sourceIcon(), position: 'top' },
  ]);
  private readonly sourceIcon = viewChild.required<TemplateRef<unknown>>('sourceIcon');
  protected readonly inspectorPath = INSPECTOR_ICON;
  protected readonly sourcePath = SOURCE_ICON;

  /** The rail selects the id of one of its items. */
  protected togglePanel(id: string): void {
    this.rightPanel.toggle(id as RightPanel);
  }

  /** The button in the source panel: the panel closes, and its button of the rail has the focus. */
  protected closeSource(): void {
    this.rightPanel.show(null);
    this.element.nativeElement
      .querySelector<HTMLElement>('hx-activity-bar button[data-id="source"]')
      ?.focus();
  }

  /** What was chosen in the activity bar; `false` for a view, which is the shell's to show. */
  protected openedSettings(id: string): boolean {
    if (id !== SETTINGS_TAB_ID) return false;
    this.registry.openSettings();
    // A sidebar over the editor would hide the tab.
    if (this.sidebar.narrow()) this.sidebar.setOpen(false);
    return true;
  }

  /** A sidebar over the editor gives way to what was chosen in it; the focus goes to its button. */
  protected chosen(): void {
    if (!this.sidebar.narrow()) return;
    this.sidebar.setOpen(false);
    const shown = this.views().find(({ id }) => id === this.view())?.label;
    this.element.nativeElement
      .querySelector<HTMLElement>(`hx-activity-bar button[aria-label="${shown}"]`)
      ?.focus();
  }

  protected readonly diagramsPath = DIAGRAMS_ICON;

  protected readonly commands = inject(MenuCommands);
  protected readonly commandPalette = inject(COMMAND_PALETTE);
  /** Its chunk is loaded from the first time it is asked for. */
  protected readonly paletteWanted = computed(() => this.commands.paletteAsked() > 0);
  protected readonly paletteKeys = hxShortcut('Mod+K');
  protected readonly searchPath = SEARCH_ICON;

  /** The canvas of the diagram shown, whose zoom the status bar shows. */
  protected readonly canvas = computed(
    () => this.active()?.injector.get(CanvasControls).canvas() ?? null,
  );
  protected readonly zoom = computed(() => Math.round((this.canvas()?.scale() ?? 1) * 100));
  protected readonly zoomMinimum = ZOOM_LIMITS.min * 100;
  protected readonly zoomMaximum = ZOOM_LIMITS.max * 100;
  protected readonly updates = inject(DESKTOP_UPDATES);
  /** Stays undefined where the host has no version, as in the browser. */
  protected readonly version = signal<string | undefined>(undefined);

  constructor() {
    // Each does what its control in the window does; the native menu has them too.
    const remove = this.commands.addFrame(() => [
      { id: 'palette', label: 'Command Palette', run: () => this.commands.askForPalette() },
      {
        id: 'toggle-sidebar',
        label: 'Toggle Sidebar',
        run: () => this.sidebar.setOpen(!this.sidebar.open()),
      },
      {
        id: 'toggle-inspector',
        label: 'Toggle Inspector',
        // A narrow window has no rail: the inspector floats over the canvas.
        enabled: this.rightPanel.docked(),
        run: () => this.rightPanel.toggle('inspector'),
      },
      {
        id: 'toggle-source',
        label: 'Toggle Source',
        // Beside the canvas of a narrow window there is only a source with a document.
        enabled: this.rightPanel.docked() || !!this.active(),
        run: () => this.rightPanel.toggle('source'),
      },
    ]);
    inject(DestroyRef).onDestroy(remove);
    effect(() => {
      if (this.explorer.shows() === 0) return;
      untracked(() => {
        this.view.set('explorer');
        this.sidebar.setOpen(true);
      });
    });
    const title = inject(Title);
    effect(() => title.setTitle(windowTitle(this.active())));
    inject(HOST)
      .extension(APP_VERSION)
      ?.then(
        (version) => this.version.set(version),
        (error: unknown) => console.error(error),
      );
  }

  protected setZoom(percent: number): void {
    this.canvas()?.setScale(percent / 100);
  }

  /**
   * The zoom item does nothing on a click on its percentage that already reads 100, which the zoom
   * may do only rounded.
   */
  protected zoomClicked({ target }: Event): void {
    if ((target as Element).closest('.hx-status-zoom-level')) this.setZoom(100);
  }
}
