import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import {
  DocumentMessages,
  ErrorBanner,
  FileActions,
  Icon,
  type IconName,
  LazyPart,
  Theme,
  THEME_CHOICES,
  type ThemeChoice,
} from '@gravionlabs/cartouche-editor';
import { HxAppShell, HxAppToolbar } from '@gravionlabs/helix-app/frame';
import { DEMO_NOTICE } from './demo/demo-notice-token';
import { BrowserHost } from './host/browser-host';
import { QUESTION_DIALOG } from './host/question-dialog-loader';

const THEMES: Record<ThemeChoice, { readonly label: string; readonly icon: IconName }> = {
  system: { label: 'System theme', icon: 'systemTheme' },
  light: { label: 'Light theme', icon: 'lightTheme' },
  dark: { label: 'Dark theme', icon: 'darkTheme' },
  'high-contrast': { label: 'High contrast', icon: 'contrastTheme' },
};

@Component({
  selector: 'app-root',
  imports: [
    DocumentMessages,
    ErrorBanner,
    FileActions,
    HxAppShell,
    HxAppToolbar,
    Icon,
    LazyPart,
    NgComponentOutlet,
    RouterOutlet,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly theme = inject(Theme);
  private readonly host = inject(BrowserHost);
  protected readonly demoNotice = inject(DEMO_NOTICE);

  /** From the first question on; the dialog stays, so that closing it gives the focus back. */
  protected readonly asked = linkedSignal<boolean, boolean>({
    source: () => this.host.asked() !== null,
    computation: (asked, before) => asked || (before?.value ?? false),
  });
  protected readonly questionDialog = inject(QUESTION_DIALOG);

  protected readonly choices = THEME_CHOICES.map((value) => ({ value, ...THEMES[value] }));
  protected readonly icon = computed(() => THEMES[this.theme.choice()].icon);

  protected chooseTheme(value: string): void {
    const choice = THEME_CHOICES.find((candidate) => candidate === value);
    if (choice) this.theme.choose(choice);
  }
}
