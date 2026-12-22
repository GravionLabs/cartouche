// jsdom lays out nothing and has no rectangles of a text range. CodeMirror measures its text with
// them after a frame, which would throw outside of any test and fail the run.
if (!('getClientRects' in Range.prototype)) {
  Object.assign(Range.prototype, {
    getClientRects: () => [],
    getBoundingClientRect: () => new DOMRect(),
  });
}
