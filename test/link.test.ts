import { describe, expect, it } from 'vitest';
import { parseFeature } from '../src/core/gherkin';
import { pathAtLine, previewLocation } from '../src/core/link';
import { buildScopeGraph } from '../src/core/scopeGraph';
import { parseGraphMessage, parsePreviewMessage } from '../src/shared/protocol';

const URI = 'file:///ws/a.feature';
const source = `Feature: Shop
  Background:
    Given a shop

  Scenario: Browse
    When I browse

  Scenario Outline: Buy <item>
    When I buy <item>
    Examples:
      | item |
      | pen  |
      | ink  |
`;

function graph(expanded: string[] = []) {
  return buildScopeGraph([parseFeature(source, URI)], { tagExpression: '', expandedRowIds: new Set(expanded) }).graph;
}

describe('linking the preview to the graph', () => {
  it('finds the path of a scenario or outline by the line it starts at', () => {
    expect(pathAtLine(graph(), URI, 5)).toBe(`${URI}#L5`);
    expect(pathAtLine(graph(), URI, 8)).toBe(`${URI}#L8:template`);
  });

  it('maps an example row to its outline template, or to its own path when it is shown', () => {
    expect(pathAtLine(graph(), URI, 12)).toBe(`${URI}#L8:template`);
    expect(pathAtLine(graph([`${URI}#L12`]), URI, 12)).toBe(`${URI}#L12`);
  });

  it('finds no path for the feature, the background, or another file', () => {
    expect(pathAtLine(graph(), URI, 1)).toBeUndefined();
    expect(pathAtLine(graph(), URI, 2)).toBeUndefined();
    expect(pathAtLine(graph(), 'file:///ws/b.feature', 5)).toBeUndefined();
  });

  it('shows a step in a file a preview already shows, otherwise its first location', () => {
    const a = { uri: 'file:///ws/a.feature', line: 3 };
    const b = { uri: 'file:///ws/b.feature', line: 7 };
    expect(previewLocation([a, b], ['file:///ws/b.feature'])).toEqual(b);
    expect(previewLocation([a, b], ['file:///ws/c.feature'])).toEqual(a);
    expect(previewLocation([], ['file:///ws/a.feature'])).toBeUndefined();
  });

  it('validates the link messages', () => {
    expect(parsePreviewMessage({ type: 'select', line: 5 })).toEqual({ type: 'select', line: 5 });
    expect(parsePreviewMessage({ type: 'select', line: 0 })).toBeUndefined();
    expect(parseGraphMessage({ type: 'selectNode', nodeId: 'n1' })).toEqual({ type: 'selectNode', nodeId: 'n1' });
    expect(parseGraphMessage({ type: 'selectNode', nodeId: 3 })).toBeUndefined();
    expect(parseGraphMessage({ type: 'selectNode', nodeId: 'x'.repeat(5000) })).toBeUndefined();
  });
});
