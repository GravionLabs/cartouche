// jsdom lays out nothing and has no rectangles of a text range. CodeMirror measures its text with
// them after a frame, which would throw outside of any test and fail the run.
if (!('getClientRects' in Range.prototype)) {
  Object.assign(Range.prototype, {
    getClientRects: () => [],
    getBoundingClientRect: () => new DOMRect(),
  });
}

// Nor elementsFromPoint, which f-flow asks where a line was dropped. It has to be here before any
// spec file loads: axe-core installs one of its own into a page without it, which throws in jsdom.
if (!('elementsFromPoint' in document)) {
  Object.assign(document, { elementsFromPoint: () => [] });
}
