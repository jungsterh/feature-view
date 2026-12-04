// Choose which Paths feed the graph. Filters keep or drop whole paths. Pure.

import { parse } from '@cucumber/tag-expressions';
import type { SpecPath } from './model';

export type TagFilter = (tags: readonly string[]) => boolean;

export type TagFilterResult = { ok: true; test: TagFilter } | { ok: false; error: string };

/** Compile a Cucumber tag expression. An empty expression keeps every path. */
export function compileTagFilter(expression: string): TagFilterResult {
  const trimmed = expression.trim();
  if (trimmed === '') {
    return { ok: true, test: () => true };
  }
  try {
    const node = parse(trimmed);
    return { ok: true, test: (tags) => node.evaluate([...tags]) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export interface PathSelection {
  /** Paths to aggregate into the graph. */
  graphPaths: SpecPath[];
  /** Example rows that pass the filter, by template path id, in source order. */
  rowsByTemplate: Map<string, SpecPath[]>;
}

export interface SelectOptions {
  tagFilter?: TagFilter;
  /** Example rows the user expanded into concrete paths. */
  expandedRowIds?: ReadonlySet<string>;
}

export function selectPaths(all: readonly SpecPath[], options: SelectOptions = {}): PathSelection {
  const passes = options.tagFilter ?? (() => true);
  const expanded = options.expandedRowIds ?? new Set<string>();
  const rowsByTemplate = new Map<string, SpecPath[]>();
  const allRowsByTemplate = new Map<string, number>();

  for (const path of all) {
    if (path.kind !== 'exampleRow' || !path.templateId) {
      continue;
    }
    allRowsByTemplate.set(path.templateId, (allRowsByTemplate.get(path.templateId) ?? 0) + 1);
    if (passes(path.tags)) {
      const rows = rowsByTemplate.get(path.templateId) ?? [];
      rows.push(path);
      rowsByTemplate.set(path.templateId, rows);
    }
  }

  const graphPaths: SpecPath[] = [];
  for (const path of all) {
    switch (path.kind) {
      case 'scenario':
        if (passes(path.tags)) {
          graphPaths.push(path);
        }
        break;
      case 'template': {
        const hasRows = (allRowsByTemplate.get(path.id) ?? 0) > 0;
        // An outline is shown when one of its rows passes; an outline without
        // rows is judged by its own tags.
        if (hasRows ? rowsByTemplate.has(path.id) : passes(path.tags)) {
          graphPaths.push(path);
        }
        break;
      }
      case 'exampleRow':
        if (expanded.has(path.id) && passes(path.tags)) {
          graphPaths.push(path);
        }
        break;
    }
  }
  return { graphPaths, rowsByTemplate };
}
