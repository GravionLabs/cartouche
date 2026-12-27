import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import {
  CanvasControls,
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
  HxStatusVersion,
  HxStatusZoom,
} from '@gravionlabs/helix-app/workbench';
import { HxPaletteButton } from '@gravionlabs/helix-app';
import { hxShortcut } from '@gravionlabs/helix-ui';
import { COMMAND_PALETTE } from './command-palette-loader';
import { DEMO_NOTICE } from './demo/demo-notice-token';
import { DiagramsView } from './diagrams-view';
import { APP_VERSION } from './host/app-version';
import { BrowserHost } from './host/browser-host';
import { QUESTION_DIALOG } from './host/question-dialog-loader';
import { INSPECTOR_MIN_WIDTH, InspectorState } from './inspector-state';
import { NoticeToasts } from './notice-toasts';
import { SIDEBAR_MIN_WIDTH, SidebarState } from './sidebar-state';
import { ThemeMenu } from './theme-menu';
import { windowTitle } from './window-title';

/** A magnifying glass, from Material Icons (Apache 2.0). */
const SEARCH_ICON =
  'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z';

/** A side panel, from Material Icons (Apache 2.0): "view_sidebar". */
const INSPECTOR_ICON = 'M16 20h6v-7h-6v7zm0-16v7h6V4h-6zM2 20h12V4H2v16z';

/** A folder of diagrams, from Material Icons (Apache 2.0). */
const DIAGRAMS_ICON =
  'M20 6h-8l-2-2H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6 10H6v-2h8v2zm4-4H6v-2h12v2z';

@Component({
  selector: 'app-root',
  imports: [
    DiagramsView,
    DocumentMessages,
    ErrorBanner,
    ExportAction,
    FileActions,
    HxActivityBar,
    HxAppShell,
    HxAppToolbar,
    HxPaletteButton,
    HxStatusBar,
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
  host: { '(window:resize)': 'sidebar.measure(); inspector.measure()' },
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

  protected readonly active = inject(DocumentRegistry).active;

  protected readonly sidebar = inject(SidebarState);
  protected readonly sidebarMinWidth = SIDEBAR_MIN_WIDTH;
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly diagramsIcon = viewChild.required<TemplateRef<unknown>>('diagramsIcon');
  protected readonly views = computed<readonly HxActivityBarItem[]>(() => [
    { id: 'diagrams', label: 'Diagrams', icon: this.diagramsIcon(), position: 'top' },
  ]);

  protected readonly inspector = inject(InspectorState);
  protected readonly inspectorMinWidth = INSPECTOR_MIN_WIDTH;
  private readonly inspectorIcon = viewChild.required<TemplateRef<unknown>>('inspectorIcon');
  protected readonly panels = computed<readonly HxActivityBarItem[]>(() => [
    { id: 'inspector', label: 'Inspector', icon: this.inspectorIcon(), position: 'top' },
  ]);
  protected readonly inspectorPath = INSPECTOR_ICON;

  /** A sidebar over the editor gives way to what was chosen in it; the focus goes to its button. */
  protected chosen(): void {
    if (!this.sidebar.narrow()) return;
    this.sidebar.setOpen(false);
    this.element.nativeElement.querySelector<HTMLElement>('hx-activity-bar button')?.focus();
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
  /** Stays undefined where the host has no version, as in the browser. */
  protected readonly version = signal<string | undefined>(undefined);

  constructor() {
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
