import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import {
  DocumentMessages,
  DocumentRegistry,
  ErrorBanner,
  ExportAction,
  FileActions,
  Icon,
  LazyPart,
  Theme,
  ViewActions,
} from '@gravionlabs/cartouche-editor';
import {
  HxActivityBar,
  type HxActivityBarItem,
  HxAppShell,
  HxAppToolbar,
} from '@gravionlabs/helix-app/workbench';
import { DEMO_NOTICE } from './demo/demo-notice-token';
import { DiagramsView } from './diagrams-view';
import { BrowserHost } from './host/browser-host';
import { QUESTION_DIALOG } from './host/question-dialog-loader';
import { SIDEBAR_MIN_WIDTH, SidebarState } from './sidebar-state';
import { ThemeMenu } from './theme-menu';
import { windowTitle } from './window-title';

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
    Icon,
    LazyPart,
    NgComponentOutlet,
    RouterOutlet,
    ThemeMenu,
    ViewActions,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '(window:resize)': 'sidebar.measure()' },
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

  constructor() {
    const title = inject(Title);
    effect(() => title.setTitle(windowTitle(this.active())));
  }

  /** A sidebar over the editor gives way to what was chosen in it; the focus goes to its button. */
  protected chosen(): void {
    if (!this.sidebar.narrow()) return;
    this.sidebar.setOpen(false);
    this.element.nativeElement.querySelector<HTMLElement>('hx-activity-bar button')?.focus();
  }

  protected readonly diagramsPath = DIAGRAMS_ICON;
}
