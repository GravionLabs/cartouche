// ESLint runs only the template rules of Helix; everything about TypeScript is oxlint's.
import helix, { helixAllow } from '@gravionlabs/helix-lint/eslint';
import angular from 'angular-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // The templates of specs are those of test hosts, which are no part of an app.
  globalIgnores(['**/*.spec.ts', '**/*.d.ts', '**/generated/**']),
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser },
    // Hands the inline templates of components to the rules of the templates.
    processor: angular.processInlineTemplates,
    // The disable comments in these files are those of oxlint.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
  },
  helix,
  // Findings from before the lint: no new file joins these lists.
  helixAllow({
    files: [
      'apps/web/src/app/theme-menu.ts/*.html',
      'packages/editor/src/canvas/line-bend-handles.ts/*.html',
      'packages/editor/src/canvas/note-field.ts/*.html',
      'packages/editor/src/inspector/annotation-inspector.html',
      'packages/editor/src/inspector/color-swatches.ts/*.html',
      'packages/editor/src/inspector/inspector-frame.ts/*.html',
      'packages/editor/src/inspector/inspector-section.ts/*.html',
      'packages/editor/src/kinds/activity/activity-inspector.html',
      'packages/editor/src/kinds/c4/c4-inspector.html',
      'packages/editor/src/kinds/class/class-canvas.html',
      'packages/editor/src/kinds/class/class-inspector.html',
      'packages/editor/src/kinds/class/member-bar.ts/*.html',
      'packages/editor/src/kinds/component/component-inspector.html',
      'packages/editor/src/kinds/deployment/deployment-inspector.html',
      'packages/editor/src/kinds/dfd/dfd-inspector.html',
      'packages/editor/src/kinds/er/cardinality-choice.ts/*.html',
      'packages/editor/src/kinds/er/er-canvas.html',
      'packages/editor/src/kinds/er/er-inspector.html',
      'packages/editor/src/kinds/flowchart/flowchart-inspector.html',
      'packages/editor/src/kinds/mindmap/mindmap-canvas.html',
      'packages/editor/src/kinds/mindmap/mindmap-inspector.html',
      'packages/editor/src/kinds/nesting-section.ts/*.html',
      'packages/editor/src/kinds/relation-choice.ts/*.html',
      'packages/editor/src/kinds/rename-field.ts/*.html',
      'packages/editor/src/kinds/sequence/sequence-canvas.html',
      'packages/editor/src/kinds/sequence/sequence-inspector.html',
      'packages/editor/src/kinds/state/state-inspector.html',
      'packages/editor/src/kinds/use-case/use-case-inspector.html',
      'packages/editor/src/shell/diagram-details.ts/*.html',
      'packages/editor/src/shell/export-menu.ts/*.html',
      'packages/editor/src/shell/find.ts/*.html',
      'packages/editor/src/shell/grid-menu.ts/*.html',
      'packages/editor/src/shell/import-menu.ts/*.html',
      'packages/editor/src/shell/layout-menu.ts/*.html',
      'packages/editor/src/shell/new-dialog.ts/*.html',
      'packages/editor/src/shell/problems-menu.ts/*.html',
      'packages/editor/src/shell/shell.html',
      'packages/editor/src/source/source-panel.html',
    ],
    rules: ['helix/no-raw-control'],
    reason: 'Raw controls with styles of their own, from before the lint',
  }),
  helixAllow({
    files: [
      'apps/web/src/app/host/question-dialog.ts/*.html',
      'apps/web/src/app/settings/settings-page.ts/*.html',
      'packages/editor/src/canvas/line-insert-button.ts/*.html',
      'packages/editor/src/kinds/activity/activity-canvas.html',
      'packages/editor/src/kinds/flowchart/flowchart-canvas.html',
      'packages/editor/src/kinds/next-element-button.ts/*.html',
      'packages/editor/src/kinds/state/state-canvas.html',
      'packages/editor/src/shell/file-change-banner.ts/*.html',
      'packages/editor/src/shell/lazy-part.ts/*.html',
      'packages/editor/src/shell/session-editor.html',
      'packages/editor/src/shell/shell.html',
    ],
    rules: ['helix/button-look'],
    reason: 'Quiet buttons on the canvas and in messages, from before the lint',
  }),
  helixAllow({
    files: [
      'packages/editor/src/kinds/er/cardinality-choice.ts/*.html',
      'packages/editor/src/kinds/sequence/sequence-canvas.html',
      'packages/editor/src/kinds/sequence/walkthrough-panel.ts/*.html',
      'packages/editor/src/shell/draft-banner.ts/*.html',
    ],
    rules: ['helix/one-primary-button'],
    reason: 'Choices of equal weight side by side, from before the lint',
  }),
);
