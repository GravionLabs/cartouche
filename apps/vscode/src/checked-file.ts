import { diagramEnding } from './kinds';

/**
 * Whether the findings of a document are listed: a diagram file inside a folder of the workspace,
 * wherever its files are, or else one on the disk or not saved yet. A comparison shows the old
 * version of a file under another address, which is neither.
 */
export function isCheckedFile(scheme: string, path: string, inWorkspace: boolean): boolean {
  return (
    diagramEnding(path) !== undefined && (inWorkspace || scheme === 'file' || scheme === 'untitled')
  );
}
