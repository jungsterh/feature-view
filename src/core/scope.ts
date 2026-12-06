// Resolve what each Scope covers for an anchor file. Works on URI strings. Pure.

import type { ScopeKind } from '../shared/protocol';

export interface ScopeBases {
  /** The anchor file itself. */
  file: string;
  /** The anchor's folder; the scope includes all subfolders. */
  folder: string;
  /** The workspace root that contains the anchor, if any. */
  workspace?: string;
}

/**
 * With nested workspace roots, the innermost root that contains the anchor
 * wins, matching how VS Code assigns a file to a workspace folder.
 */
export function scopeBases(anchorUri: string, workspaceRootUris: readonly string[]): ScopeBases {
  const slash = anchorUri.lastIndexOf('/');
  const folder = slash > 0 ? anchorUri.slice(0, slash) : anchorUri;
  let workspace: string | undefined;
  for (const root of workspaceRootUris) {
    const normalized = root.endsWith('/') ? root.slice(0, -1) : root;
    if (anchorUri.startsWith(`${normalized}/`) && (!workspace || normalized.length > workspace.length)) {
      workspace = normalized;
    }
  }
  return workspace ? { file: anchorUri, folder, workspace } : { file: anchorUri, folder };
}

export function availableScopes(bases: ScopeBases): ScopeKind[] {
  return bases.workspace ? ['file', 'folder', 'workspace'] : ['file', 'folder'];
}

/** True when `uri` is inside the scope (the scope's files are found elsewhere; this guards paths). */
export function isInScope(uri: string, scope: ScopeKind, bases: ScopeBases): boolean {
  switch (scope) {
    case 'file':
      return uri === bases.file;
    case 'folder':
      return uri.startsWith(`${bases.folder}/`);
    case 'workspace':
      return bases.workspace !== undefined && uri.startsWith(`${bases.workspace}/`);
  }
}

/**
 * The folder and glob to watch for a scope that no workspace folder contains,
 * or undefined when the workspace watcher already covers it.
 */
export function scopeWatchPattern(scope: ScopeKind, bases: ScopeBases): { base: string; pattern: string } | undefined {
  if (bases.workspace) {
    return undefined;
  }
  if (scope === 'file') {
    return { base: bases.folder, pattern: bases.file.slice(bases.folder.length + 1) };
  }
  return { base: bases.folder, pattern: '**/*.feature' };
}
