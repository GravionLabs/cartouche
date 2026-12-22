import { minimalChange } from './code-editor';
import { createCodeMirrorEditor } from './codemirror-editor';

describe('minimalChange', () => {
  it.each([
    ['aaa', 'aa'],
    ['aa', 'aaa'],
    ['abcabc', 'abcxabc'],
    ['', 'abc'],
    ['one\ntwo\nthree', 'one\nthree'],
  ])('turns %j into %j', (from, to) => {
    const change = minimalChange(from, to);
    expect(from.slice(0, change.from) + change.insert + from.slice(change.to)).toBe(to);
  });
});

describe('the CodeMirror editor', () => {
  it('reports the cursor of the user, not changes from outside, and marks ranges', () => {
    const parent = document.body.appendChild(document.createElement('div'));
    const onChange = vi.fn<(text: string) => void>();
    const onCursor = vi.fn<(line: number, column: number) => void>();
    const editor = createCodeMirrorEditor(parent, {
      text: 'a: 1\nb: 2\n',
      onChange,
      onCursor,
      onBlur: () => {},
    });

    editor.setText('a: 1\nb: 3\n');
    editor.mark([{ line: 2, column: 1, endLine: 3, endColumn: 1 }]);
    editor.showError({ message: 'Broken.', line: 9, column: 9 });

    expect(onChange).not.toHaveBeenCalled();
    expect(onCursor).not.toHaveBeenCalled();
    expect(parent.querySelector('.cx-marked')?.textContent).toBe('b: 3');

    editor.reveal(2, 4);
    expect(onCursor).toHaveBeenCalledWith(2, 4);

    editor.destroy();
    parent.remove();
  });

  it('leaves a dropped file to the page and keeps its text', async () => {
    const parent = document.body.appendChild(document.createElement('div'));
    const onChange = vi.fn<(text: string) => void>();
    const onPageDrop = vi.fn<(event: Event) => void>();
    document.addEventListener('drop', onPageDrop);
    const editor = createCodeMirrorEditor(parent, {
      text: 'mine: 1',
      onChange,
      onCursor: () => {},
      onBlur: () => {},
    });
    const content = parent.querySelector('.cm-content')!;
    const file = new File(['theirs: 2'], 'theirs.uml.yaml');
    const event = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), {
      clientX: 0,
      clientY: 0,
      dataTransfer: { types: ['Files'], files: [file], getData: () => '' },
    });

    content.dispatchEvent(event);

    // CodeMirror would read the file first and insert its text later.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(content.textContent).toBe('mine: 1');
    expect(onChange).not.toHaveBeenCalled();
    expect(onPageDrop).toHaveBeenCalledOnce();

    document.removeEventListener('drop', onPageDrop);
    editor.destroy();
    parent.remove();
  });
});
