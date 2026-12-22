import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppErrorHandler, AppErrors } from './app-errors';

describe('AppErrorHandler', () => {
  let handler: ErrorHandler;
  let errors: AppErrors;
  const log = vi.fn<(...data: unknown[]) => void>();

  beforeEach(() => {
    log.mockClear();
    vi.spyOn(console, 'error').mockImplementation(log);
    TestBed.configureTestingModule({
      providers: [{ provide: ErrorHandler, useClass: AppErrorHandler }],
    });
    handler = TestBed.inject(ErrorHandler);
    errors = TestBed.inject(AppErrors);
  });

  afterEach(() => vi.restoreAllMocks());

  it('reports an error and writes it to the console once', () => {
    const error = new Error('Broken.');

    handler.handleError(error);

    expect(errors.current()).toEqual({ message: 'Broken.' });
    expect(log.mock.calls).toEqual([[error]]);
  });

  it.each([
    ['a text', 'oops', 'oops'],
    ['an object', { code: 1 }, '{"code":1}'],
    ['an error without a message', new TypeError(), 'TypeError'],
  ])('has a message for %s', (_, thrown, message) => {
    handler.handleError(thrown);

    expect(errors.current()?.message).toBe(message);
  });

  it('keeps the report of an error that comes again', () => {
    handler.handleError(new Error('Broken.'));
    const first = errors.current();

    handler.handleError(new Error('Broken.'));

    expect(errors.current()).toBe(first);
  });

  it('only logs the notice of the browser about a resize observer', () => {
    handler.handleError(new Error('ResizeObserver loop completed with undelivered notifications.'));

    expect(errors.current()).toBeNull();
    expect(log).toHaveBeenCalledOnce();
  });
});
