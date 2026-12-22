import { TestBed } from '@angular/core/testing';
import { describeHostContract } from '@gravionlabs/cartouche-editor/testing';
import { QuestionDialog } from './question-dialog';
import { WebHost } from './web-host';

describeHostContract('WebHost', [], () => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async () => {} },
  });
  const host = new WebHost();
  const unused = () => {
    throw new Error('not used by a host without abilities');
  };
  return {
    host,
    // The answers come after the question is asked.
    answerNext: (id) => queueMicrotask(() => host.answer(id)),
    cancelNextDialog: () => queueMicrotask(() => host.answer(null)),
    writeFile: unused,
    readFile: unused,
    pickNext: unused,
    failNextWrite: unused,
    requestOpen: unused,
    changeDocument: unused,
  };
});

describe('QuestionDialog', () => {
  const question = (title: string) => ({
    title,
    message: 'Sure?',
    answers: [{ id: 'yes', label: 'Yes' }],
  });

  async function render() {
    const fixture = TestBed.createComponent(QuestionDialog);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, dialog: element.querySelector('dialog')! };
  }

  it('shows one question after the other and resolves each with its answer', async () => {
    const host = TestBed.inject(WebHost);
    const { fixture, element, dialog } = await render();
    expect(dialog.open).toBe(false);

    const first = host.confirm(question('First'));
    const second = host.confirm(question('Second'));
    await fixture.whenStable();
    expect(dialog.open).toBe(true);
    expect(element.querySelector('h2')?.textContent).toBe('First');

    element.querySelector('button')!.click();
    await expect(first).resolves.toBe('yes');
    await fixture.whenStable();
    expect(element.querySelector('h2')?.textContent).toBe('Second');

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await expect(second).resolves.toBeNull();
    await fixture.whenStable();
    expect(dialog.open).toBe(false);
  });
});
