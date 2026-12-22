import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { type DiagramEditorKind, provideEditorKinds } from '../documents/editor-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { Shell } from './shell';

// What the specs of the toolbar menus share: the shell with its documents.

// jsdom has no ResizeObserver; f-flow uses it to track node sizes.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

export async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 50));
  await TestBed.inject(ApplicationRef).whenStable();
}

export async function shellWith(...kinds: DiagramEditorKind[]) {
  TestBed.configureTestingModule({
    providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(...kinds)],
  });
  const registry = TestBed.inject(DocumentRegistry);
  const fixture: ComponentFixture<Shell> = TestBed.createComponent(Shell);
  const element: HTMLElement = fixture.nativeElement;
  await settle();
  const find = (selector: string) => element.querySelector<HTMLElement>(selector);
  const click = async (selector: string) => {
    find(selector)!.click();
    await settle();
  };
  return { registry, element, find, click };
}
