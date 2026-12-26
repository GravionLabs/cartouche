import { ChangeDetectionStrategy, Component, effect, inject, linkedSignal } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import {
  DocumentMessages,
  DocumentRegistry,
  ErrorBanner,
  ExportAction,
  FileActions,
  LazyPart,
  Theme,
  ViewActions,
} from '@gravionlabs/cartouche-editor';
import { HxAppShell, HxAppToolbar } from '@gravionlabs/helix-app/workbench';
import { DEMO_NOTICE } from './demo/demo-notice-token';
import { BrowserHost } from './host/browser-host';
import { QUESTION_DIALOG } from './host/question-dialog-loader';
import { ThemeMenu } from './theme-menu';
import { windowTitle } from './window-title';

@Component({
  selector: 'app-root',
  imports: [
    DocumentMessages,
    ErrorBanner,
    ExportAction,
    FileActions,
    HxAppShell,
    HxAppToolbar,
    LazyPart,
    NgComponentOutlet,
    RouterOutlet,
    ThemeMenu,
    ViewActions,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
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

  constructor() {
    const title = inject(Title);
    effect(() => title.setTitle(windowTitle(this.active())));
  }
}
