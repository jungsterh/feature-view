// Progressive expansion: decide which graph nodes to render under a node budget. Pure.

import type { BehaviorGraph } from './graph';

export interface ExpansionState {
  /** Nodes whose children the user asked to see, even past the budget. */
  expanded: ReadonlySet<string>;
  /** Nodes whose children the user asked to hide. */
  collapsed: ReadonlySet<string>;
}

export interface VisibleGraph {
  nodeIds: Set<string>;
  /** For each visible node with hidden descendants, how many are hidden. */
  hiddenDescendants: Map<string, number>;
}

/**
 * Breadth-first from the root, so shallow structure is shown first. A node's
 * children are shown all together or not at all, so a visible branch never
 * looks like the only continuation when it is not.
 */
export function computeVisible(graph: BehaviorGraph, maxNodes: number, state: ExpansionState): VisibleGraph {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const subtreeSize = new Map<string, number>();
  const sizeOf = (id: string): number => {
    const cached = subtreeSize.get(id);
    if (cached !== undefined) {
      return cached;
    }
    // Iterative post-order to avoid deep recursion on long paths.
    const stack: Array<{ id: string; done: boolean }> = [{ id, done: false }];
    while (stack.length > 0) {
      const top = stack.pop()!;
      const node = byId.get(top.id);
      if (!node) {
        continue;
      }
      if (top.done) {
        let size = 1;
        for (const childId of node.childIds) {
          size += subtreeSize.get(childId) ?? 0;
        }
        subtreeSize.set(top.id, size);
      } else {
        stack.push({ id: top.id, done: true });
        for (const childId of node.childIds) {
          if (!subtreeSize.has(childId)) {
            stack.push({ id: childId, done: false });
          }
        }
      }
    }
    return subtreeSize.get(id) ?? 1;
  };

  const nodeIds = new Set<string>();
  const hiddenDescendants = new Map<string, number>();
  if (!byId.has(graph.rootId)) {
    return { nodeIds, hiddenDescendants };
  }
  nodeIds.add(graph.rootId);
  const queue = [graph.rootId];
  for (let head = 0; head < queue.length; head++) {
    const node = byId.get(queue[head])!;
    if (node.childIds.length === 0) {
      continue;
    }
    const show =
      !state.collapsed.has(node.id) &&
      (state.expanded.has(node.id) || nodeIds.size + node.childIds.length <= maxNodes);
    if (show) {
      for (const childId of node.childIds) {
        nodeIds.add(childId);
        queue.push(childId);
      }
    } else {
      hiddenDescendants.set(node.id, sizeOf(node.id) - 1);
    }
  }
  return { nodeIds, hiddenDescendants };
}

/** Ancestors of the given nodes that must be expanded for all of them to show. */
export function ancestorsToExpand(graph: BehaviorGraph, nodeIds: Iterable<string>): Set<string> {
  const parentOf = new Map(graph.nodes.map((node) => [node.id, node.parentId]));
  const result = new Set<string>();
  for (const id of nodeIds) {
    let parent = parentOf.get(id) ?? null;
    while (parent !== null && !result.has(parent)) {
      result.add(parent);
      parent = parentOf.get(parent) ?? null;
    }
  }
  return result;
}
