import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import {
  DocumentMessages,
  ErrorBanner,
  FileActions,
  Icon,
  type IconName,
  Theme,
  THEME_CHOICES,
  type ThemeChoice,
} from '@gravionlabs/cartouche-editor';
import { HxAppShell, HxAppToolbar } from '@gravionlabs/helix-app/frame';
import { QuestionDialog } from './host/question-dialog';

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
    QuestionDialog,
    RouterOutlet,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly theme = inject(Theme);

  protected readonly choices = THEME_CHOICES.map((value) => ({ value, ...THEMES[value] }));
  protected readonly icon = computed(() => THEMES[this.theme.choice()].icon);

  protected chooseTheme(value: string): void {
    const choice = THEME_CHOICES.find((candidate) => candidate === value);
    if (choice) this.theme.choose(choice);
  }
}
