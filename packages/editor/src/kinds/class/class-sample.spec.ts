import { classDiagramEditor } from './class-diagram-editor';

describe('the sample of class diagrams', () => {
  it('is a document without findings', async () => {
    const { kind, sample } = classDiagramEditor;
    const { model } = kind.parse(await sample!.load());

    expect(model.classes.length).toBeGreaterThan(1);
    expect(kind.validate(model)).toEqual([]);
  });
});
