import { describe, expect, it } from 'vitest';
import { compileTagFilter, selectPaths } from '../src/core/filter';
import { parseFeature } from '../src/core/gherkin';
import { buildGraph, ROOT_ID, type BehaviorGraph, type GraphNode } from '../src/core/graph';
import { buildPaths } from '../src/core/paths';
import { buildScopeGraph } from '../src/core/scopeGraph';

function scope(files: Record<string, string>, tagExpression = '', expanded: string[] = []) {
  const parsed = Object.entries(files).map(([uri, source]) => parseFeature(source, uri));
  return buildScopeGraph(parsed, { tagExpression, expandedRowIds: new Set(expanded) });
}

function nodeByText(graph: BehaviorGraph, text: string): GraphNode[] {
  return graph.nodes.filter((node) => node.step?.text === text);
}

function children(graph: BehaviorGraph, node: GraphNode): GraphNode[] {
  return node.childIds.map((id) => graph.nodes.find((candidate) => candidate.id === id)!);
}

const A = 'file:///ws/a.feature';
const B = 'file:///ws/b.feature';

describe('behavior graph', () => {
  it('shares identical prefixes and branches where steps differ', () => {
    const { graph } = scope({
      [A]: `Feature: F
  Background:
    Given logged in
  Scenario: Create
    When create
    Then created
  Scenario: Delete
    When delete
    Then deleted
`,
    });
    const root = graph.nodes.find((node) => node.id === ROOT_ID)!;
    expect(root.childIds).toHaveLength(1);
    const [login] = children(graph, root);
    expect(login.step).toMatchObject({ type: 'Context', text: 'logged in' });
    expect(login.pathCount).toBe(2);
    expect(login.locations).toEqual([{ uri: A, line: 3 }]);
    expect(children(graph, login).map((node) => node.step?.text)).toEqual(['create', 'delete']);
    expect(graph.edges.find((edge) => edge.source === ROOT_ID)?.pathCount).toBe(2);
  });

  it('does not merge equal steps that follow different prefixes', () => {
    const { graph } = scope({
      [A]: `Feature: F
  Scenario: One
    Given a
    Then done
  Scenario: Two
    Given b
    Then done
`,
    });
    const done = nodeByText(graph, 'done');
    expect(done).toHaveLength(2);
    expect(new Set(done.map((node) => node.parentId)).size).toBe(2);
  });

  it('does not merge steps that differ only in effective type', () => {
    const { graph } = scope({
      [A]: `Feature: F
  Scenario: One
    Given x
  Scenario: Two
    Then x
  Scenario: Three
    * x
`,
    });
    expect(nodeByText(graph, 'x').map((node) => node.step?.type).sort()).toEqual(['Context', 'Outcome', 'Unknown']);
  });

  it('keeps text exactly as written, with no case or whitespace normalization', () => {
    const { graph } = scope({
      [A]: `Feature: F
  Scenario: One
    Given a user
  Scenario: Two
    Given A user
  Scenario: Three
    Given a  user
`,
    });
    expect(graph.nodes.filter((node) => node.parentId === ROOT_ID)).toHaveLength(3);
  });

  it('treats different table cells or doc string media types as different steps', () => {
    const { graph } = scope({
      [A]: `Feature: F
  Scenario: One
    Given t
      | a |
  Scenario: Two
    Given t
      | b |
  Scenario: Three
    Given t
      | a |
  Scenario: Four
    Given d
      """json
      {}
      """
  Scenario: Five
    Given d
      """
      {}
      """
`,
    });
    expect(nodeByText(graph, 't')).toHaveLength(2);
    expect(nodeByText(graph, 't').map((node) => node.pathCount).sort()).toEqual([1, 2]);
    expect(nodeByText(graph, 'd')).toHaveLength(2);
  });

  it('records a path end on a node that continues into a longer path', () => {
    const { graph } = scope({
      [A]: `Feature: F
  Scenario: Short
    Given x
    When y
  Scenario: Long
    Given x
    When y
    Then z
  Scenario: Same as short
    Given x
    When y
`,
    });
    const [y] = nodeByText(graph, 'y');
    expect(y.childIds).toHaveLength(1);
    expect(y.ends.map((end) => end.name)).toEqual(['Short', 'Same as short']);
    expect(y.pathCount).toBe(3);
    const short = graph.paths.find((path) => path.name === 'Short')!;
    expect(short.endNodeId).toBe(y.id);
  });

  it('merges identical prefixes across files and lists every source location', () => {
    const { graph } = scope({
      [B]: `Feature: B
  Scenario: B1
    Given logged in
    Then b
`,
      [A]: `Feature: A
  Scenario: A1
    Given logged in
    Then a
`,
    });
    const [login] = nodeByText(graph, 'logged in');
    expect(login.pathCount).toBe(2);
    expect(login.locations).toEqual([
      { uri: A, line: 3 },
      { uri: B, line: 3 },
    ]);
  });

  it('counts paths separately from source locations for background steps', () => {
    const { graph } = scope({
      [A]: `Feature: F
  Background:
    Given setup
  Scenario: One
    Then a
  Scenario: Two
    Then b
  Scenario: Three
    Then c
`,
    });
    const [setup] = nodeByText(graph, 'setup');
    expect(setup.pathCount).toBe(3);
    expect(setup.locations).toHaveLength(1);
  });

  it('puts a path with no steps as a path end on the root', () => {
    const { graph } = scope({ [A]: 'Feature: F\n  Scenario: Empty\n' });
    expect(graph.nodes).toHaveLength(1);
    expect(graph.nodes[0].ends.map((end) => end.name)).toEqual(['Empty']);
  });

  it('produces the same node ids when rebuilt', () => {
    const files = { [A]: 'Feature: F\n  Scenario: S\n    Given a\n    Then b\n' };
    expect(scope(files).graph.nodes.map((node) => node.id)).toEqual(scope(files).graph.nodes.map((node) => node.id));
  });
});

describe('outlines in the graph', () => {
  const outline = `Feature: F
  Scenario Outline: Buy
    Given shop
    When I buy <item>
    Then I pay
    Examples:
      | item |
      | pen  |
      | car  |
  Scenario: Plain
    Given shop
    When I buy pen
    Then I pay
`;

  it('shows one template path whose end lists the example rows, without concrete rows', () => {
    const { graph } = scope({ [A]: outline });
    const [templateStep] = graph.nodes.filter((node) => node.step?.template);
    expect(templateStep.step?.text).toBe('I buy <item>');
    const [pay] = children(graph, templateStep);
    const templateEnd = pay.ends.find((end) => end.kind === 'template')!;
    expect(templateEnd.exampleRows?.map((row) => [row.name, row.values, row.expanded])).toEqual([
      ['Buy', ['pen'], false],
      ['Buy', ['car'], false],
    ]);
    // Each row carries the outline's own steps filled in, without the background.
    expect(templateEnd.exampleRows?.[1].steps).toEqual([
      { type: 'Context', text: 'shop' },
      { type: 'Action', text: 'I buy car' },
      { type: 'Outcome', text: 'I pay' },
    ]);
    expect(graph.paths.map((path) => path.kind).sort()).toEqual(['scenario', 'template']);
    // The template step and the concrete step are different nodes under the shared prefix.
    expect(nodeByText(graph, 'shop')).toHaveLength(1);
    expect(nodeByText(graph, 'I buy pen')).toHaveLength(1);
  });

  it('merges an outline step with a literal step of the same type, text and argument', () => {
    const { graph } = scope({
      [A]: `Feature: F
  Scenario Outline: Parameterized
    Given value <value>
    Then outline result
    Examples:
      | value |
      | 123   |
  Scenario: Literal
    Given value <value>
    Then literal result
`,
    });
    const matching = nodeByText(graph, 'value <value>');
    expect(matching).toHaveLength(1);
    expect(matching[0].pathCount).toBe(2);
    // Template metadata stays on the node without splitting it.
    expect(matching[0].step?.template).toBe(true);
    expect(children(graph, matching[0]).map((node) => node.step?.text).sort()).toEqual(['literal result', 'outline result']);
  });

  it('keeps filled data tables and doc strings in example row details', () => {
    const { graph } = scope({
      [A]: `Feature: F
  Scenario Outline: S
    Given request
      | account | <value> |
    When body
      """json
      {"account":"<value>"}
      """
    Examples:
      | value |
      | 123   |
`,
    });
    const [row] = graph.nodes.flatMap((node) => node.ends).flatMap((end) => end.exampleRows ?? []);
    expect(row.steps.map((step) => step.argument)).toEqual([
      { kind: 'dataTable', rows: [['account', '123']] },
      { kind: 'docString', mediaType: 'json', content: '{"account":"123"}' },
    ]);
  });

  it('adds an expanded example row as a concrete path that merges with an identical scenario', () => {
    const { graph } = scope({ [A]: outline }, '', [`${A}#L8`]);
    const [buyPen] = nodeByText(graph, 'I buy pen');
    expect(buyPen.pathCount).toBe(2);
    expect(nodeByText(graph, 'I buy car')).toHaveLength(0);
    const rows = graph.nodes.flatMap((node) => node.ends).flatMap((end) => end.exampleRows ?? []);
    expect(rows.find((row) => row.values[0] === 'pen')?.expanded).toBe(true);
  });
});

describe('tag filter', () => {
  const tagged = `@shop
Feature: F
  @fast
  Scenario: Fast
    Given a
  @slow
  Scenario: Slow
    Given b
  Scenario Outline: O
    Given <x>
    @fast
    Examples:
      | x |
      | c |
    Examples:
      | x |
      | d |
`;

  it('keeps whole paths matching a Cucumber tag expression, with inherited tags', () => {
    const { graph } = scope({ [A]: tagged }, '@shop and not @slow');
    expect(graph.paths.map((path) => path.name)).toEqual(['O', 'Fast']);
  });

  it('shows an outline template only with the example rows that pass', () => {
    const { graph } = scope({ [A]: tagged }, '@fast');
    const end = graph.nodes.flatMap((node) => node.ends).find((candidate) => candidate.kind === 'template')!;
    expect(end.exampleRows?.map((row) => row.values)).toEqual([['c']]);
    expect(scope({ [A]: tagged }, '@slow').graph.paths.map((path) => path.name)).toEqual(['Slow']);
  });

  it('reports an invalid expression and filters nothing', () => {
    const result = scope({ [A]: tagged }, '@a and (');
    expect(result.tagError).toBeTruthy();
    expect(result.graph.paths).toHaveLength(3);
    expect(compileTagFilter('  ').ok).toBe(true);
  });

  it('judges an outline without rows by its own tags', () => {
    const parsed = parseFeature('Feature: F\n  @t\n  Scenario Outline: O\n    Given <x>\n', A);
    const all = buildPaths(parsed);
    const filter = compileTagFilter('@t');
    if (!filter.ok) throw new Error('bad filter');
    expect(selectPaths(all, { tagFilter: filter.test }).graphPaths).toHaveLength(1);
    const other = compileTagFilter('@other');
    if (!other.ok) throw new Error('bad filter');
    expect(buildGraph(selectPaths(all, { tagFilter: other.test })).paths).toHaveLength(0);
  });
});

describe('malformed files in scope', () => {
  it('leaves out a file that fails to parse and reports it', () => {
    const result = scope({
      [A]: 'Feature: F\n  Scenario: S\n    Given a\n',
      [B]: 'pFeature: Broken\n',
    });
    expect(result.skipped.map((entry) => [entry.uri, entry.issue.location?.line])).toEqual([[B, 1]]);
    expect(result.graph.paths.map((path) => path.name)).toEqual(['S']);
  });
});
