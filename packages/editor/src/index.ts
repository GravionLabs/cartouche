// The canvas itself is `@gravionlabs/cartouche-editor/canvas`: it brings f-flow, which the start of a
// program does not need.
export type { CanvasGroupContext, CanvasNodeContext } from './canvas/canvas-node-template';
export type {
  CanvasConnection,
  CanvasGroup,
  CanvasLink,
  CanvasMarker,
  CanvasMove,
  CanvasNode,
  CanvasPoint,
  CanvasPort,
  CanvasRelink,
  CanvasSide,
  CanvasText,
} from './canvas/canvas-model';
export { CanvasControls, ZOOM_LIMITS } from './canvas/canvas-controls';
export {
  DocumentRegistry,
  type OpenContent,
  type OpenDocument,
} from './documents/document-registry';
export { DocumentStore, HISTORY_LIMIT } from './documents/document-store';
export { SETTINGS_TAB, SETTINGS_TAB_ID, type SettingsTab } from './documents/settings-tab';
export { DRAFT_PAUSE, DraftStore, type FailedDraft } from './documents/draft-store';
export { FileSessionStore } from './documents/file-session';
export { type FileChange, FileWatch } from './documents/file-watch';
export {
  EDITOR_KINDS,
  provideEditorKinds,
  type DiagramEditorKind,
  type DiagramEditorModule,
  type ImportFormat,
  type DiagramSample,
  type DetailsContribution,
  type CommandContribution,
  type CommandGroup,
  type LayoutContribution,
  type ArrangeContribution,
} from './documents/editor-kind';
export { DocumentFindings, type ElementMark } from './documents/findings';
export { DocumentView, Selection, type Viewport } from './documents/view-state';
export { HOST } from './host/host-token';
export { AppErrorHandler, AppErrors, type AppError } from './shell/app-errors';
export { activityDiagramEditor } from './kinds/activity/activity-diagram-editor';
export { c4DiagramEditor } from './kinds/c4/c4-diagram-editor';
export { classDiagramEditor } from './kinds/class/class-diagram-editor';
export { componentDiagramEditor } from './kinds/component/component-diagram-editor';
export { dataFlowDiagramEditor } from './kinds/dfd/dfd-diagram-editor';
export { deploymentDiagramEditor } from './kinds/deployment/deployment-diagram-editor';
export { erDiagramEditor } from './kinds/er/er-diagram-editor';
export { flowchartEditor } from './kinds/flowchart/flowchart-editor';
export { mindMapEditor } from './kinds/mindmap/mindmap-editor';
export { stateDiagramEditor } from './kinds/state/state-diagram-editor';
export { useCaseDiagramEditor } from './kinds/use-case/use-case-diagram-editor';
export { DocumentFiles, type FileMessage } from './shell/document-files';
export { DocumentMessages } from './shell/document-messages';
export { ErrorBanner } from './shell/error-banner';
export {
  Theme,
  THEME_CHOICES,
  THEME_STORAGE_KEY,
  type ThemeChoice,
  type ThemeName,
} from './theme/theme';
export { OPEN_MODAL } from './shortcuts/shortcuts';
export {
  GRID_SIZE_STORAGE_KEY,
  GRID_SIZES,
  GRID_SNAP_STORAGE_KEY,
  GridPreference,
  type GridSize,
} from './canvas/grid-preference';
export { DocumentTabs } from './shell/document-tabs';
export { type FrameCommand, MenuCommands } from './shell/menu-commands';
export { SVG_TO_PNG, type Png, type SvgToPng } from './shell/png';
export { ExportAction } from './shell/export-action';
export { printInDocument } from './host/print-view';
export { FOLDER_OPENER, type FolderOpener } from './shell/folder-opener';
export { FileActions, NewDocuments } from './shell/file-actions';
export { NEW_DIALOG } from './shell/new-dialog-loader';
export type { NewChoice } from './shell/new-dialog';
export { takesPictures, writePicture, type PictureWindow } from './host/clipboard-picture';
export { fileEnding, fileNameProblem, withEnding } from './host/file-name';
export { Icon, type IconName } from './shell/icon';
export { InspectorPanel } from './shell/inspector-panel';
export { DockedSourcePanel } from './shell/docked-source-panel';
export { SOURCE_MIN_WIDTH, SourcePanelState } from './shell/source-panel-state';
export { LazyPart } from './shell/lazy-part';
export { RecentFiles } from './shell/recent-files';
export { SessionEditor } from './shell/session-editor';
export { Shell } from './shell/shell';
export { EditorToolbar } from './shell/toolbar';
export { ViewActions } from './shell/view-actions';
export {
  HOST_ABILITIES,
  HostError,
  HostExtensionToken,
  HostUnsupportedError,
  type ClipboardContent,
  type DocumentSession,
  type Draft,
  type DraftStorage,
  type FileSessionStorage,
  type FileEntry,
  type FileFilter,
  type FileRef,
  type FolderEntry,
  type FolderListing,
  type FolderRef,
  type Host,
  type HostAbility,
  type HostErrorCode,
  type MenuCommand,
  type MenuGroup,
  type OpenOptions,
  type OpenedFile,
  type OutputFile,
  type PrintPage,
  type Question,
  type RecentFile,
  type SaveOptions,
  type SessionFile,
  type StoredFileSession,
  type SessionDocument,
  type StoredDraft,
  type UnreadableDraft,
} from './host/host';
