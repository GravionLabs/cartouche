import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { CanvasOpenLine } from '../canvas/canvas-model';
import { NextElementMenu } from './next-element-menu';

const LINE: CanvasOpenLine = { sourceId: 'a', at: { x: 5, y: 6 }, point: { x: 50, y: 60 } };

describe('NextElementMenu', () => {
  let fixture: ComponentFixture<NextElementMenu<string>>;
  let back: HTMLButtonElement;
  let chosen: { line: CanvasOpenLine; type: string }[];

  beforeEach(async () => {
    fixture = TestBed.createComponent<NextElementMenu<string>>(NextElementMenu);
    fixture.componentRef.setInput('label', 'Add the next one');
    fixture.componentRef.setInput('elements', [
      { type: 'box', label: 'Box' },
      { type: 'bar', label: 'Bar' },
      { type: 'end', label: 'End' },
    ]);
    chosen = [];
    fixture.componentInstance.chosen.subscribe((choice) => chosen.push(choice));
    back = document.createElement('button');
    document.body.append(back, fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    back.remove();
  });

  const entries = () => [...document.querySelectorAll<HTMLElement>('.hx-menu-item')];
  const focused = () => document.activeElement?.textContent?.trim();
  async function open(line = LINE): Promise<void> {
    fixture.componentInstance.open(line, back);
    await vi.waitFor(() => expect(focused()).toBe('Box'));
  }
  async function press(key: string, keyCode: number): Promise<void> {
    const on = document.activeElement as HTMLElement;
    on.dispatchEvent(
      new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }),
    );
    // A browser makes a click of Enter on a button, jsdom does not.
    if (key === 'Enter') on.click();
    await fixture.whenStable();
  }
  const closed = () => vi.waitFor(() => expect(entries()).toEqual([]));

  it('offers the elements with the first one chosen, which Enter takes', async () => {
    await open();
    expect(entries().map((entry) => entry.textContent!.trim())).toEqual(['Box', 'Bar', 'End']);
    expect(document.querySelector('[role=menu]')!.getAttribute('aria-label')).toBe(
      'Add the next one',
    );

    await press('Enter', 13);
    await closed();

    expect(chosen).toEqual([{ line: LINE, type: 'box' }]);
    expect(document.activeElement).toBe(back);
  });

  it('goes to another one with the arrow keys', async () => {
    await open();

    await press('ArrowDown', 40);
    expect(focused()).toBe('Bar');
    await press('ArrowUp', 38);
    await press('ArrowUp', 38);
    expect(focused()).toBe('End');
    await press('Enter', 13);

    expect(chosen.map(({ type }) => type)).toEqual(['end']);
  });

  it('takes the one that is clicked', async () => {
    await open();

    entries()[1]!.click();
    await closed();

    expect(chosen.map(({ type }) => type)).toEqual(['bar']);
  });

  it('takes nothing with Escape and gives the focus back', async () => {
    await open();

    await press('Escape', 27);
    await closed();

    expect(chosen).toEqual([]);
    expect(document.activeElement).toBe(back);
  });

  it('takes nothing with a click elsewhere', async () => {
    await open();

    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    document.body.click();
    await closed();

    expect(chosen).toEqual([]);
    await vi.waitFor(() => expect(document.activeElement).toBe(back));
  });

  it('stays open at the click that follows the release of the line', async () => {
    fixture.componentInstance.open(LINE, back);
    document.body.click();

    await vi.waitFor(() => expect(focused()).toBe('Box'));
  });

  it('is for the last line when another one follows', async () => {
    const other = { ...LINE, sourceId: 'b' };
    await open();
    await open(other);

    await press('Enter', 13);

    expect(chosen).toEqual([{ line: other, type: 'box' }]);
  });

  it('does not open once it is destroyed', async () => {
    fixture.componentInstance.open(LINE, back);
    fixture.destroy();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(entries()).toEqual([]);
  });
});
