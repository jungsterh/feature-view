// Messages between the extension host and webviews, with validators for every
// message a webview sends. Webview input is untrusted.

import type { BehaviorGraph } from '../core/graph';

export type ScopeKind = 'file' | 'folder' | 'workspace';
export const SCOPE_KINDS: readonly ScopeKind[] = ['file', 'folder', 'workspace'];

// ---- Preview ----

export type PreviewToHost =
  | { type: 'ready' }
  | { type: 'reveal'; line: number }
  /** The user moved to the section starting at this line (links to the graph). */
  | { type: 'select'; line: number };

export interface PreviewUpdate {
  type: 'update';
  html: string;
  /** The file shown; a change means the preview switched files. */
  document: string;
  /** A line to highlight after rendering (selected in the graph). */
  highlightLine?: number;
}

/** Highlight the steps at a line, selected in the graph. */
export interface PreviewHighlight {
  type: 'highlight';
  line: number;
}

export type HostToPreview = PreviewUpdate | PreviewHighlight;

// ---- Graph ----

export type GraphToHost =
  | { type: 'ready' }
  | { type: 'reveal'; uri: string; line: number }
  | { type: 'setScope'; scope: ScopeKind }
  | { type: 'setTagFilter'; expression: string }
  | { type: 'toggleRow'; pathId: string }
  /** The user selected a step node (links to the preview). */
  | { type: 'selectNode'; nodeId: string };

/** Highlight a path, selected in the preview; an empty id clears it. */
export interface GraphHighlight {
  type: 'highlightPath';
  pathId: string;
}

export interface SkippedFile {
  uri: string;
  label: string;
  message: string;
  line?: number;
}

export interface GraphUpdate {
  type: 'graph';
  graph: BehaviorGraph;
  scope: ScopeKind;
  availableScopes: ScopeKind[];
  scopeLabel: string;
  fileCount: number;
  tagExpression: string;
  tagError?: string;
  skipped: SkippedFile[];
  maxNodes: number;
  /** Display labels for source URIs (workspace-relative paths). */
  fileLabels: Record<string, string>;
}

// ---- Validation ----

const MAX_STRING = 2000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isShortString(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_STRING;
}

function isLine(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10_000_000;
}

export function parsePreviewMessage(value: unknown): PreviewToHost | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  if (value.type === 'ready') {
    return { type: 'ready' };
  }
  if ((value.type === 'reveal' || value.type === 'select') && isLine(value.line)) {
    return { type: value.type, line: value.line };
  }
  return undefined;
}

export function parseGraphMessage(value: unknown): GraphToHost | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  switch (value.type) {
    case 'ready':
      return { type: 'ready' };
    case 'reveal':
      return isShortString(value.uri) && isLine(value.line) ? { type: 'reveal', uri: value.uri, line: value.line } : undefined;
    case 'setScope':
      return SCOPE_KINDS.includes(value.scope as ScopeKind) ? { type: 'setScope', scope: value.scope as ScopeKind } : undefined;
    case 'setTagFilter':
      return isShortString(value.expression) ? { type: 'setTagFilter', expression: value.expression } : undefined;
    case 'toggleRow':
      return isShortString(value.pathId) ? { type: 'toggleRow', pathId: value.pathId } : undefined;
    case 'selectNode':
      return isShortString(value.nodeId) ? { type: 'selectNode', nodeId: value.nodeId } : undefined;
    default:
      return undefined;
  }
}
