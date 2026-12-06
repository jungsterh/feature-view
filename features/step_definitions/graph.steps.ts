import assert from 'node:assert/strict';
import { type DataTable, Then, When } from '@cucumber/cucumber';
import type { ExampleRowRef } from '../../src/core/graph';
import { buildScopeGraph } from '../../src/core/scopeGraph';
import type { FeatureViewWorld } from '../support/world';

function openGraph(world: FeatureViewWorld, tagExpression = '', expandedRowIds: string[] = []): void {
  world.graph = buildScopeGraph(world.parsedFiles(), { tagExpression, expandedRowIds: new Set(expandedRowIds) });
}

When('I open the behavior graph', function (this: FeatureViewWorld) {
  openGraph(this);
});

When('I open the behavior graph filtered by {string}', function (this: FeatureViewWorld, expression: string) {
  openGraph(this, expression);
});

When(
  'I open the behavior graph with the example row on line {int} of {string} expanded',
  function (this: FeatureViewWorld, line: number, name: string) {
    openGraph(this, '', [`${this.uriOf(name)}#L${line}`]);
  }
);

Then(/^the graph has (\d+) nodes? for "(.*)"$/, function (this: FeatureViewWorld, count: string, text: string) {
  assert.equal(this.nodesFor(text).length, Number(count));
});

Then('the step {string} is on {int} paths', function (this: FeatureViewWorld, text: string, count: number) {
  assert.equal(this.nodeFor(text).pathCount, count);
});

Then('the step {string} is written in {int} places', function (this: FeatureViewWorld, text: string, count: number) {
  assert.equal(this.nodeFor(text).locations.length, count);
});

Then('the steps after {string} are:', function (this: FeatureViewWorld, text: string, table: DataTable) {
  const { nodes } = this.requireGraph().graph;
  const next = this.nodeFor(text).childIds.map((id) => nodes.find((node) => node.id === id)?.step?.text);
  assert.deepEqual(next.sort(), table.raw().map(([cell]) => cell).sort());
});

Then('the scenario {string} ends at {string}', function (this: FeatureViewWorld, scenario: string, text: string) {
  assert.ok(
    this.nodeFor(text).ends.some((end) => end.name === scenario),
    `"${scenario}" does not end at "${text}"`
  );
});

Then('the step {string} is marked as an outline template', function (this: FeatureViewWorld, text: string) {
  assert.equal(this.nodeFor(text).step?.template, true);
});

Then('the outline {string} lists the example rows:', function (this: FeatureViewWorld, outline: string, table: DataTable) {
  assert.deepEqual(
    rowsOf(this, outline).map((row) => row.values),
    table.raw()
  );
});

Then(
  'example row {string} of the outline {string} has a data table with {string} and {string}',
  function (this: FeatureViewWorld, value: string, outline: string, first: string, second: string) {
    const row = exampleRow(this, outline, value);
    const tables = row.steps.flatMap((step) => (step.argument?.kind === 'dataTable' ? [step.argument.rows] : []));
    assert.deepEqual(tables, [[[first, second]]]);
  }
);

Then(
  'example row {string} of the outline {string} has a {string} doc string {string}',
  function (this: FeatureViewWorld, value: string, outline: string, mediaType: string, content: string) {
    const row = exampleRow(this, outline, value);
    const docs = row.steps.flatMap((step) => (step.argument?.kind === 'docString' ? [step.argument] : []));
    assert.deepEqual(docs, [{ kind: 'docString', mediaType, content }]);
  }
);

Then('the graph contains the scenarios:', function (this: FeatureViewWorld, table: DataTable) {
  const names = this.requireGraph().graph.paths.map((path) => path.name);
  assert.deepEqual(names.sort(), table.raw().map(([cell]) => cell).sort());
});

Then('the tag filter reports an error', function (this: FeatureViewWorld) {
  assert.ok(this.requireGraph().tagError, 'no tag filter error');
});

Then('{string} is skipped with a parse error on line {int}', function (this: FeatureViewWorld, name: string, line: number) {
  const skipped = this.requireGraph().skipped.find((entry) => entry.uri === this.uriOf(name));
  assert.ok(skipped, `${name} was not skipped`);
  assert.equal(skipped.issue.location?.line, line);
});

function rowsOf(world: FeatureViewWorld, outline: string): ExampleRowRef[] {
  const ends = world.requireGraph().graph.nodes.flatMap((node) => node.ends);
  const end = ends.find((candidate) => candidate.kind === 'template' && candidate.name === outline);
  assert.ok(end, `no outline named "${outline}" in the graph`);
  return end.exampleRows ?? [];
}

function exampleRow(world: FeatureViewWorld, outline: string, value: string): ExampleRowRef {
  const row = rowsOf(world, outline).find((candidate) => candidate.values.includes(value));
  assert.ok(row, `the outline "${outline}" has no example row with "${value}"`);
  return row;
}
