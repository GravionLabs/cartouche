import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CanvasControls } from '../canvas/canvas-controls';
import { DiagramDetails } from './diagram-details';

describe('DiagramDetails', () => {
  let fixture: ComponentFixture<DiagramDetails>;
  let element: HTMLElement;
  let controls: CanvasControls;
  const name = signal('Orders');
  const description = signal('');
  let calls: string[];

  beforeEach(async () => {
    name.set('Orders');
    description.set('');
    calls = [];
    controls = new CanvasControls();
    fixture = TestBed.createComponent(DiagramDetails);
    fixture.componentRef.setInput('controls', controls);
    fixture.componentRef.setInput('details', {
      name,
      description,
      setName: (value: string) => {
        calls.push(`name ${value}`);
        if (value.trim()) name.set(value.trim());
      },
      setDescription: (value: string) => {
        calls.push(`description ${value}`);
        description.set(value.trim());
      },
    });
    element = fixture.nativeElement;
    document.body.append(element);
    await fixture.whenStable();
  });

  afterEach(() => element.remove());

  const input = () => element.querySelector<HTMLInputElement>('input')!;
  const area = () => element.querySelector<HTMLTextAreaElement>('textarea');
  const toggle = () => element.querySelector<HTMLButtonElement>('button')!;
  const type = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    field.value = value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const unfold = async () => {
    toggle().click();
    await fixture.whenStable();
  };

  it('shows the name and keeps the description folded away', () => {
    expect(input().value).toBe('Orders');
    expect(input().getAttribute('aria-label')).toBe('Diagram name');
    expect(area()).toBeNull();
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('has the border, radius and shadow of every card', () => {
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    expect(css).toContain('border: 1px solid var(--cx-card-border-color)');
    expect(css).toContain('border-radius: var(--cx-card-radius)');
    expect(css).toContain('box-shadow: var(--cx-card-shadow)');
  });

  it('commits the name, and shows the old one again when it is refused', async () => {
    type(input(), ' Shop ');
    await fixture.whenStable();
    expect(input().value).toBe('Shop');

    type(input(), '  ');
    expect(input().value).toBe('Shop');
    expect(calls).toEqual(['name  Shop ', 'name   ']);
  });

  it('folds out for the description and commits it', async () => {
    await unfold();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(toggle().getAttribute('aria-label')).toBe('Hide the description');

    type(area()!, 'What is sold.');
    await fixture.whenStable();
    expect(calls).toEqual(['description What is sold.']);
    expect(toggle().classList).toContain('filled');
  });

  it('folds with Escape and gives the focus to its button', async () => {
    await unfold();
    area()!.focus();
    area()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();

    expect(area()).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('commits what is typed before the file is saved', () => {
    input().value = 'Saved';
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));

    expect(name()).toBe('Saved');
  });

  it('leaves the field on a press elsewhere, so that it commits', () => {
    input().focus();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    expect(document.activeElement).not.toBe(input());
  });

  it('tells the canvas what it hides at the top, until it is gone', () => {
    const rect = { width: 10, height: 10 } as DOMRect;
    element.getBoundingClientRect = () => rect;

    expect(controls.keptClear()).toEqual([rect]);
    fixture.destroy();
    expect(controls.covered()).toEqual([]);
  });

  it('tells what stands at the top left how much room it takes', async () => {
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(changed: () => void) {
          resized = changed;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    const own = TestBed.createComponent(DiagramDetails);
    own.componentRef.setInput('controls', controls);
    own.componentRef.setInput('details', fixture.componentInstance.details());
    const card: HTMLElement = own.nativeElement;
    const parent = document.createElement('div');
    parent.append(card);
    await own.whenStable();
    Object.defineProperties(card, {
      offsetTop: { value: 16 },
      offsetHeight: { value: 42 },
      offsetLeft: { value: 16 },
      offsetWidth: { value: 288 },
    });

    resized();
    expect(parent.style.getPropertyValue('--cx-top-left-taken')).toBe('58px');
    expect(parent.style.getPropertyValue('--cx-top-left-wide')).toBe('304px');
    own.destroy();
    expect(parent.style.getPropertyValue('--cx-top-left-taken')).toBe('');
    vi.unstubAllGlobals();
  });
});
