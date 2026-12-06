// Aggregate Paths into the Behavior graph: a trie keyed by Step identity.
// Distinct prefixes stay distinct; equal labels are never merged globally. Pure.

import type { PathSelection } from './filter';
import type { PathKind, SourceLocation, SpecPath, StepArgument, StepType } from './model';

export interface GraphStep {
  type: StepType;
  text: string;
  argument?: StepArgument;
  /** True when any path through the node reaches it with an outline step. Not part of Step identity. */
  template: boolean;
}

export interface ExampleRowRef {
  pathId: string;
  name: string;
  examplesName: string;
  header: string[];
  values: string[];
  location: SourceLocation;
  tags: string[];
  /** The outline's own steps with this row's values filled in (no background steps). */
  steps: Array<{ type: StepType; text: string; argument?: StepArgument }>;
  expanded: boolean;
}

export interface PathEnd {
  pathId: string;
  kind: PathKind;
  name: string;
  featureName: string;
  location: SourceLocation;
  /** For an outline template path: its example rows that pass the filters. */
  exampleRows?: ExampleRowRef[];
}

export interface GraphNode {
  id: string;
  parentId: string | null;
  depth: number;
  /** Absent only for the root. */
  step?: GraphStep;
  /** Paths through this node, in insertion order. */
  pathIds: string[];
  pathCount: number;
  /** Distinct lines where this node's step is written. */
  locations: SourceLocation[];
  ends: PathEnd[];
  childIds: string[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  pathCount: number;
}

export interface PathSummary {
  id: string;
  kind: PathKind;
  name: string;
  featureName: string;
  ruleName?: string;
  location: SourceLocation;
  tags: string[];
  /** The node where the path ends (the root for a path with no steps). */
  endNodeId: string;
}

export interface BehaviorGraph {
  rootId: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  paths: PathSummary[];
}

export const ROOT_ID = 'root';

/** The parts of a step that make up its Step identity: effective type, exact text and argument. */
export function stepIdentityKey(step: Pick<GraphStep, 'type' | 'text' | 'argument'>): string {
  return JSON.stringify([step.type, step.text, step.argument ?? null]);
}

export function buildGraph(selection: PathSelection, expandedRowIds: ReadonlySet<string> = new Set()): BehaviorGraph {
  const root: GraphNode = newNode(ROOT_ID, null, 0, undefined);
  const nodes = new Map<string, GraphNode>([[ROOT_ID, root]]);
  const childByKey = new Map<string, string>();
  const keyById = new Map<string, string>();
  const edges = new Map<string, GraphEdge>();
  const summaries: PathSummary[] = [];

  for (const path of selection.graphPaths) {
    let current = root;
    current.pathIds.push(path.id);
    for (const pathStep of path.steps) {
      const step: GraphStep = {
        type: pathStep.type,
        text: pathStep.text,
        template: pathStep.template,
        ...(pathStep.argument ? { argument: pathStep.argument } : {}),
      };
      const childKey = `${current.id}\u0001${stepIdentityKey(step)}`;
      let childId = childByKey.get(childKey);
      if (!childId) {
        childId = uniqueId(hash(childKey), childKey, keyById);
        childByKey.set(childKey, childId);
        const child = newNode(childId, current.id, current.depth + 1, step);
        nodes.set(childId, child);
        current.childIds.push(childId);
      }
      const child = nodes.get(childId)!;
      if (pathStep.template && child.step && !child.step.template) {
        child.step.template = true;
      }
      child.pathIds.push(path.id);
      addLocation(child.locations, pathStep.location);

      const edgeId = `${current.id}->${childId}`;
      const edge = edges.get(edgeId) ?? { id: edgeId, source: current.id, target: childId, pathCount: 0 };
      edge.pathCount += 1;
      edges.set(edgeId, edge);
      current = child;
    }
    current.ends.push(toPathEnd(path, selection, expandedRowIds));
    summaries.push({
      id: path.id,
      kind: path.kind,
      name: path.name,
      featureName: path.featureName,
      ...(path.ruleName ? { ruleName: path.ruleName } : {}),
      location: path.location,
      tags: path.tags,
      endNodeId: current.id,
    });
  }

  for (const node of nodes.values()) {
    node.pathCount = node.pathIds.length;
  }
  return { rootId: ROOT_ID, nodes: [...nodes.values()], edges: [...edges.values()], paths: summaries };
}

function toPathEnd(path: SpecPath, selection: PathSelection, expandedRowIds: ReadonlySet<string>): PathEnd {
  const end: PathEnd = {
    pathId: path.id,
    kind: path.kind,
    name: path.name,
    featureName: path.featureName,
    location: path.location,
  };
  if (path.kind === 'template') {
    end.exampleRows = (selection.rowsByTemplate.get(path.id) ?? []).map((row) => ({
      pathId: row.id,
      name: row.name,
      examplesName: row.exampleRow?.examplesName ?? '',
      header: row.exampleRow?.header ?? [],
      values: row.exampleRow?.values ?? [],
      location: row.location,
      tags: row.tags,
      steps: row.steps
        .filter((step) => !step.fromBackground)
        .map((step) => ({ type: step.type, text: step.text, ...(step.argument ? { argument: step.argument } : {}) })),
      expanded: expandedRowIds.has(row.id),
    }));
  }
  return end;
}

function newNode(id: string, parentId: string | null, depth: number, step: GraphStep | undefined): GraphNode {
  return {
    id,
    parentId,
    depth,
    ...(step ? { step } : {}),
    pathIds: [],
    pathCount: 0,
    locations: [],
    ends: [],
    childIds: [],
  };
}

function addLocation(locations: SourceLocation[], location: SourceLocation): void {
  if (!locations.some((existing) => existing.uri === location.uri && existing.line === location.line)) {
    locations.push(location);
  }
}

function uniqueId(base: string, key: string, keyById: Map<string, string>): string {
  let id = base;
  let suffix = 1;
  while (keyById.has(id) && keyById.get(id) !== key) {
    id = `${base}-${suffix++}`;
  }
  keyById.set(id, key);
  return id;
}

/** Two FNV-1a variants: stable ids across rebuilds, so view state survives refresh. */
function hash(value: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ value.length;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  return `n${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}
