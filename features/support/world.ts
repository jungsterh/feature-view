// Shared state for one scenario. Step definitions drive FeatureView's pure core
// (parser, paths, graph, preview HTML, scope rules); VS Code itself is covered
// by the integration suite in test/integration.

import { setWorldConstructor, World } from '@cucumber/cucumber';
import { parseFeature, type ParsedFeature } from '../../src/core/gherkin';
import type { GraphNode } from '../../src/core/graph';
import type { ScopeBases } from '../../src/core/scope';
import type { ScopeGraphResult } from '../../src/core/scopeGraph';

export class FeatureViewWorld extends World {
  /** Feature file sources by file name. */
  readonly files = new Map<string, string>();
  html = '';
  graph: ScopeGraphResult | undefined;
  workspaceRoots: string[] = [];
  bases: ScopeBases | undefined;

  uriOf(name: string): string {
    return `file:///ws/${name}`;
  }

  parsedFiles(): ParsedFeature[] {
    return [...this.files].map(([name, source]) => parseFeature(source, this.uriOf(name)));
  }

  requireGraph(): ScopeGraphResult {
    if (!this.graph) throw new Error('Open the behavior graph first.');
    return this.graph;
  }

  nodesFor(text: string): GraphNode[] {
    return this.requireGraph().graph.nodes.filter((node) => node.step?.text === text);
  }

  /** The one node for a step text; ambiguity is a mistake in the scenario. */
  nodeFor(text: string): GraphNode {
    const nodes = this.nodesFor(text);
    if (nodes.length !== 1) throw new Error(`Expected one node for "${text}", found ${nodes.length}.`);
    return nodes[0];
  }

  requireBases(): ScopeBases {
    if (!this.bases) throw new Error('Anchor the graph at a file first.');
    return this.bases;
  }
}

setWorldConstructor(FeatureViewWorld);
