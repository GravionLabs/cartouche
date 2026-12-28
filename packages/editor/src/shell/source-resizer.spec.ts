import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { SourcePanelState } from './source-panel-state';
import { SourceResizer } from './source-resizer';
import { MemoryStorage, provideMemoryStorage } from '../testing/memory-storage';

@Component({
  selector: 'cx-resizer-host',
  imports: [SourceResizer],
  template: `
    <div class="editor">
      <div class="canvas"><aside class="inspector"></aside></div>
      <div cxSourceResizer></div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly source = inject(SourcePanelState);
}

describe('the divider of the source panel', () => {
  let fixture: ComponentFixture<Host>;
  let element: HTMLElement;
  let total: number;
  let resized: () => void;

  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    TestBed.configureTestingModule({ providers: [provideMemoryStorage(storage)] });
    total = 1200;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ width: total, right: total }) as DOMRect,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function start(remembered?: number) {
    if (remembered) storage.write('cartouche.source-width', String(remembered));
    fixture = TestBed.createComponent(Host);
    element = fixture.nativeElement;
    await fixture.whenStable();
  }
  const divider = () => element.querySelector<HTMLElement>('[role=separator]')!;
  const value = (name: string) => Number(divider().getAttribute(`aria-value${name}`));
  const width = () => fixture.componentInstance.source.width();
  const press = async (key: string) => {
    divider().dispatchEvent(new KeyboardEvent('keydown', { key }));
    await fixture.whenStable();
  };
  const showInspector = async (shown: boolean) => {
    element.querySelector('.inspector')!.innerHTML = shown
      ? '<cx-inspector-frame></cx-inspector-frame>'
      : '';
    // What watches the inspector is told a moment later.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };

  it('has the largest width as its largest value', async () => {
    await start();

    expect(value('max')).toBe(800);

    await press('Home');

    expect(width()).toBe(800);
    expect(value('now')).toBe(800);
  });

  it('keeps the largest value up to date with the window and the inspector', async () => {
    await start();

    total = 900;
    resized();
    await fixture.whenStable();
    expect(value('max')).toBe(900 - 2 - 320);

    await showInspector(true);
    expect(value('max')).toBe(280);

    await showInspector(false);
    expect(value('max')).toBe(578);
  });

  it('leaves the canvas 320 px beside the inspector, also for a remembered width', async () => {
    await start(2000);
    await showInspector(true);

    // The inspector covers 320 px of the canvas, divider and border take 2 px.
    expect(total - 2 - width() - 320).toBe(320);
    expect(value('now')).toBe(width());
  });

  it('gives a larger window the remembered width back', async () => {
    total = 900;
    await start(600);
    expect(width()).toBe(578);

    total = 1600;
    resized();
    await fixture.whenStable();

    expect(width()).toBe(600);
  });

  it('stays at its smallest width in a window without room', async () => {
    total = 700;
    await start();
    await showInspector(true);

    expect(width()).toBe(280);
    expect(value('max')).toBe(280);
  });

  it('watches the inspector that comes back to float, after a docked one', async () => {
    total = 900;
    await start();
    element.querySelector('.inspector')!.remove();
    await new Promise((resolve) => setTimeout(resolve));
    const back = document.createElement('aside');
    back.className = 'inspector';
    element.querySelector('.canvas')!.append(back);
    await new Promise((resolve) => setTimeout(resolve));

    await showInspector(true);

    expect(value('max')).toBe(280);
  });
});
