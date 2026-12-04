// Links between the preview and the behavior graph. Pure: no VS Code imports.
import type { BehaviorGraph } from './graph';
import type { SourceLocation } from './model';

/**
 * The graph path for a scenario, outline or example row that starts at this
 * line of the preview. An example row that is not shown as its own path maps
 * to its outline's template path. Undefined for anything else (feature,
 * rule, background) or for scenarios not in the graph (filtered out).
 */
export function pathAtLine(graph: BehaviorGraph, uri: string, line: number): string | undefined {
  const own = graph.paths.find((path) => path.location.uri === uri && path.location.line === line);
  if (own) {
    return own.id;
  }
  for (const node of graph.nodes) {
    for (const end of node.ends) {
      if (end.exampleRows?.some((row) => row.location.uri === uri && row.location.line === line)) {
        return end.pathId;
      }
    }
  }
  return undefined;
}

/**
 * Where to show a graph node in the preview: one of the node's source
 * locations, preferring one in the file a preview already shows.
 */
export function previewLocation(locations: SourceLocation[], shownUris: string[]): SourceLocation | undefined {
  for (const uri of shownUris) {
    const inShown = locations.find((location) => location.uri === uri);
    if (inShown) {
      return inShown;
    }
  }
  return locations[0];
}
