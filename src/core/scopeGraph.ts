// Build the Behavior graph for one Scope from its parsed files. Pure.

import { compileTagFilter, selectPaths } from './filter';
import type { ParsedFeature } from './gherkin';
import { buildGraph, type BehaviorGraph } from './graph';
import type { ParseIssue, SpecPath } from './model';
import { buildPaths } from './paths';

export interface ScopeGraphOptions {
  tagExpression: string;
  expandedRowIds: ReadonlySet<string>;
}

export interface ScopeGraphResult {
  graph: BehaviorGraph;
  tagError?: string;
  /** Files left out because they could not be parsed. */
  skipped: Array<{ uri: string; issue: ParseIssue }>;
}

export function buildScopeGraph(files: readonly ParsedFeature[], options: ScopeGraphOptions): ScopeGraphResult {
  const skipped: ScopeGraphResult['skipped'] = [];
  const paths: SpecPath[] = [];
  // Sorted by URI so the graph does not depend on file discovery order.
  for (const file of [...files].sort((a, b) => (a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0))) {
    if (file.errors.length > 0) {
      skipped.push({ uri: file.uri, issue: file.errors[0] });
      continue;
    }
    paths.push(...buildPaths(file));
  }

  const tagFilter = compileTagFilter(options.tagExpression);
  const selection = selectPaths(paths, {
    // An invalid expression filters nothing; the error is reported instead.
    tagFilter: tagFilter.ok ? tagFilter.test : undefined,
    expandedRowIds: options.expandedRowIds,
  });
  const graph = buildGraph(selection, options.expandedRowIds);
  return { graph, skipped, ...(tagFilter.ok ? {} : { tagError: tagFilter.error }) };
}
