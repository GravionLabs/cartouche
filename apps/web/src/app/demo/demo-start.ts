import { inject } from '@angular/core';
import { DocumentFiles, DocumentRegistry, EDITOR_KINDS, HOST } from '@gravionlabs/cartouche-editor';

/** The samples the demo starts with, in the order of their tabs; the first is shown. */
export const DEMO_SAMPLES: readonly string[] = ['observer', 'sign-in'];

/**
 * Opens the samples of the demo as unchanged documents. It opens none when there are drafts to
 * restore, or when a document is open by the time the samples are loaded. Call it in an injection
 * context; it returns what does the work.
 */
export function demoStart(): () => Promise<void> {
  const kinds = inject(EDITOR_KINDS);
  const registry = inject(DocumentRegistry);
  const files = inject(DocumentFiles);
  const drafts = inject(HOST).drafts;

  async function restorable(): Promise<boolean> {
    try {
      return (await drafts?.list())?.some((draft) => !('error' in draft)) ?? false;
    } catch {
      // The editor says that the drafts could not be read; none can be restored.
      return false;
    }
  }

  async function start(): Promise<void> {
    if (await restorable()) return;
    try {
      // All loaded before the first is opened, so that the tabs appear together.
      const contents = await Promise.all(
        DEMO_SAMPLES.map(async (id) => {
          for (const editor of kinds) {
            const sample = editor.samples?.find((candidate) => candidate.id === id);
            if (!sample) continue;
            const [module, text] = await Promise.all([editor.load(), sample.load()]);
            return { module, model: module.kind.parse(text).model, name: sample.name };
          }
          throw new Error(`There is no sample "${id}".`);
        }),
      );
      // Not in front of what the visitor has opened in the meantime.
      if (registry.documents().length > 0) return;
      const [first] = contents.map(({ module, model, name }) =>
        registry.openLoaded(module, { model, name }),
      );
      registry.activate(first.id);
    } catch (error) {
      console.error(error);
      files.report('The sample diagrams could not be opened.', () => void start());
    }
  }

  return start;
}
