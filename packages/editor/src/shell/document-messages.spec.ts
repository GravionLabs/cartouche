import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DocumentRegistry } from '../documents/document-registry';
import { provideEditorKinds } from '../documents/editor-kind';
import { boxEditor } from '../documents/testing-kind';
import { HOST } from '../host/host-token';
import { MemoryHost } from '../host/memory-host';
import { DocumentMessages } from './document-messages';

describe('DocumentMessages', () => {
  it('shows the notice and the error of the active document, and closes each', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(boxEditor)],
    });
    const registry = TestBed.inject(DocumentRegistry);
    const fixture = TestBed.createComponent(DocumentMessages);
    const element = fixture.nativeElement as HTMLElement;
    const settle = () => TestBed.inject(ApplicationRef).whenStable();
    const text = (role: string) => element.querySelector(`[role=${role}]`)?.textContent?.trim();
    const close = async (name: string) => {
      element.querySelector<HTMLButtonElement>(`[aria-label="Close ${name}"]`)!.click();
      await settle();
    };

    const first = await registry.create(boxEditor);
    first.store.setNotice('Converted.');
    first.store.setError('Broken.');
    await settle();

    expect(text('status')).toBe('Converted.');
    expect(text('alert')).toBe('Broken.');

    const second = await registry.create(boxEditor);
    await settle();
    expect(element.querySelector('.pill')).toBeNull();

    registry.activate(first.id);
    await settle();
    await close('notice');
    expect(text('status')).toBeUndefined();
    expect(text('alert')).toBe('Broken.');

    await close('error');
    expect(element.querySelector('.pill')).toBeNull();
    expect(second.store.error()).toBeNull();
  });

  it('leaves the notice to the program with `errorsOnly`', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: HOST, useValue: new MemoryHost() }, provideEditorKinds(boxEditor)],
    });
    const fixture = TestBed.createComponent(DocumentMessages);
    fixture.componentRef.setInput('errorsOnly', true);
    const element = fixture.nativeElement as HTMLElement;
    const { store } = await TestBed.inject(DocumentRegistry).create(boxEditor);

    store.setNotice('Converted.');
    store.setError('Broken.');
    await TestBed.inject(ApplicationRef).whenStable();

    expect(element.querySelector('[role=status]')).toBeNull();
    expect(element.querySelector('[role=alert]')?.textContent?.trim()).toBe('Broken.');
  });
});
