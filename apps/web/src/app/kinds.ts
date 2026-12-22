// The kinds of diagrams the web app offers.
import { provideEditorKinds } from '@gravionlabs/cartouche-editor';
import { sequenceEditor } from '@gravionlabs/cartouche-editor/kinds/sequence';

export const editorKinds = provideEditorKinds(sequenceEditor);
