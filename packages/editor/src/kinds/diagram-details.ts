// The name and description that every UML diagram has, for the card over its canvas.
import { computed, inject } from '@angular/core';
import { DocumentStore } from '../documents/document-store';
import type { DetailsContribution } from '../documents/editor-kind';

interface Described {
  readonly name: string;
  readonly description?: string;
}

/** Called in the injector of a document, as `commands` of a module is. */
export function diagramDetails(): DetailsContribution {
  const store = inject<DocumentStore<Described>>(DocumentStore);
  return {
    name: computed(() => store.model().name),
    description: computed(() => store.model().description ?? ''),
    setName: (name) => {
      const next = name.trim();
      if (!next) return;
      store.apply((model) => (model.name === next ? model : { ...model, name: next }));
    },
    setDescription: (description) => {
      const next = description.trim();
      store.apply((model) => {
        if ((model.description ?? '') === next) return model;
        const { description: _, ...rest } = model;
        return next ? { ...rest, description: next } : rest;
      });
    },
  };
}
