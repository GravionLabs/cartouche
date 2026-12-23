/**
 * Waiting for the lazy imports of the unit tests, such as those of the kinds of diagrams, which
 * `whenStable()` does not wait for. It is also a setup file (`setupFiles` in `angular.json`): the
 * files of a worker share its module cache, so an import that a file leaves running is cut off when
 * the file ends, and a later file gets the failed module.
 */
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

/** Waits for what the app has started to import, for a test that expects what the import brings. */
export async function appImportsSettled(): Promise<void> {
  // Some imports start only once the app is stable, such as those after the drafts.
  await TestBed.inject(ApplicationRef).whenStable();
  await vi.dynamicImportSettled();
}

// Without the app: after the test, the test module may be gone.
afterEach(async () => {
  await vi.dynamicImportSettled();
});
