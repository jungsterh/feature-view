import { describe, expect, it } from 'vitest';
import { parseFeature } from '../src/core/gherkin';
import type { BehaviorGraph, GraphNode } from '../src/core/graph';
import { fillSegments } from '../src/core/fill';
import { renderPreviewBody } from '../src/core/previewHtml';
import { availableScopes, isInScope, scopeBases, scopeWatchPattern } from '../src/core/scope';
import { ancestorsToExpand, computeVisible } from '../src/core/visible';
import { parseGraphMessage, parsePreviewMessage } from '../src/shared/protocol';

const URI = 'file:///ws/a.feature';

describe('preview HTML', () => {
  const shop = `@tag
Feature: Shop
  Some description.

  Background:
    Given a shop

  Rule: Buying
    Scenario: Browse
      Given a catalogue:
        | item |
        | pen  |
      Then I get
        """text
        receipt
        """
    Scenario Outline: Buy <item>
      When I buy <count> <item>
      Then I pay <price>
      Examples: Cheap
        | item | count | price |
        | pen  | 2     | 1.00  |
        | ink  | 1     | 3.50  |
`;

  it('renders features, rules, backgrounds, tables and doc strings with source lines', () => {
    const html = renderPreviewBody(parseFeature(shop, URI));
    expect(html).toContain('<span class="fv-badge fv-badge-secondary">@tag</span>');
    expect(html).toContain('<h1>Shop</h1>');
    expect(html).toContain('Some description.');
    expect(html).toContain('fv-background fv-block" tabindex="0" data-line="5"');
    expect(html).toContain('<h2>Buying</h2>');
    expect(html).toContain('<tr data-line="11"><td>item</td></tr>');
    expect(html).toContain('<span class="fv-docstring-type">text</span><pre>receipt</pre>');
  });

  it('shows each example row as its own scenario with the values filled in and marked', () => {
    const html = renderPreviewBody(parseFeature(shop, URI));
    expect(html).toContain('<div class="fv-example fv-block" tabindex="0" data-line="22">');
    expect(html).toContain('<div class="fv-example-title">Buy <mark class="fv-value">pen</mark></div>');
    expect(html).toContain(
      '<span class="fv-step-keyword">When</span><span class="fv-step-text">I buy <mark class="fv-value">2</mark> <mark class="fv-value">pen</mark></span>'
    );
    expect(html).toContain('I pay <mark class="fv-value">3.50</mark>');
    // The background is shown once, not repeated in every example.
    expect(html.match(/a shop/g)).toHaveLength(1);
    // The template stays available on its own tab.
    expect(html).toContain('data-panel="template" hidden');
    expect(html).toContain('I buy <span class="fv-placeholder">&lt;count&gt;</span>');
    expect(html).toContain('<span class="fv-muted">2 examples</span>');
  });

  it('shows an outline without example rows as its template', () => {
    const html = renderPreviewBody(parseFeature(`Feature: F
  Scenario Outline: O
    Given a <thing>
`, URI));
    expect(html).not.toContain('fv-tabs');
    expect(html).toContain('a <span class="fv-placeholder">&lt;thing&gt;</span>');
    expect(html).toContain('No example rows.');
  });

  it('escapes untrusted source text, including example values', () => {
    const html = renderPreviewBody(
      parseFeature(
        `Feature: <img src=x onerror=alert(1)>
  Scenario: "q" & 's'
    Given <script>x</script>
  Scenario Outline: O
    Given <v>
    Examples:
      | v |
      | <b>bold</b> |
`,
        URI
      )
    );
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&quot;q&quot; &amp; &#39;s&#39;');
    expect(html).toContain('<mark class="fv-value">&lt;b&gt;bold&lt;/b&gt;</mark>');
  });

  it('escapes background titles', () => {
    const html = renderPreviewBody(parseFeature(`Feature: F
  Background: <strong data-x="1">Setup</strong>
    Given ready
  Scenario: S
    Then done
`, URI));
    expect(html).not.toContain('<strong');
    expect(html).toContain('<h3 class="fv-card-title">&lt;strong data-x=&quot;1&quot;&gt;Setup&lt;/strong&gt;</h3>');
  });

  it('keeps the description of a single unnamed, untagged Examples group in both tabs', () => {
    const html = renderPreviewBody(parseFeature(`Feature: F
  Scenario Outline: S
    Given <value>
    Examples:
      Use only approved account numbers.
      | value |
      | 123   |
`, URI));
    const examplesTab = html.slice(html.indexOf('data-panel="examples"'), html.indexOf('data-panel="template"'));
    const templateTab = html.slice(html.indexOf('data-panel="template"'));
    expect(examplesTab).toContain('<p class="fv-description">Use only approved account numbers.</p>');
    expect(templateTab).toContain('<p class="fv-description">Use only approved account numbers.</p>');
  });

  it('shows parse errors and keeps the source visible', () => {
    const html = renderPreviewBody(parseFeature(`pFeature: <b>x</b>
`, URI));
    expect(html).toContain('role="alert"');
    expect(html).toContain('Line 1');
    expect(html).toContain('class="fv-source"');
    expect(html).toContain('pFeature: &lt;b&gt;x&lt;/b&gt;');
  });
});

describe('fillSegments', () => {
  it('marks the filled values', () => {
    expect(fillSegments('pay <a> for <b>', ['a', 'b'], ['1', '2'], 'pay 1 for 2')).toEqual([
      { text: 'pay ', filled: false },
      { text: '1', filled: true },
      { text: ' for ', filled: false },
      { text: '2', filled: true },
    ]);
  });

  it('leaves unknown placeholders as text', () => {
    expect(fillSegments('<x> and <a>', ['a'], ['1'], '<x> and 1')).toEqual([
      { text: '<x> and ', filled: false },
      { text: '1', filled: true },
    ]);
  });

  it('gives up when its result differs from the compiler text', () => {
    expect(fillSegments('<a>', ['a'], ['1'], 'something else')).toBeUndefined();
  });
});

describe('scope resolution', () => {
  it('uses the innermost workspace root that contains the file', () => {
    const bases = scopeBases('file:///ws/app/features/a.feature', ['file:///ws', 'file:///ws/app', 'file:///other']);
    expect(bases).toEqual({
      file: 'file:///ws/app/features/a.feature',
      folder: 'file:///ws/app/features',
      workspace: 'file:///ws/app',
    });
    expect(availableScopes(bases)).toEqual(['file', 'folder', 'workspace']);
  });

  it('does not treat a sibling root with a shared name prefix as containing the file', () => {
    const bases = scopeBases('file:///ws/app2/a.feature', ['file:///ws/app']);
    expect(bases.workspace).toBeUndefined();
    expect(availableScopes(bases)).toEqual(['file', 'folder']);
  });

  it('checks that a URI is inside the scope, including subfolders', () => {
    const bases = scopeBases('file:///ws/f/a.feature', ['file:///ws']);
    expect(isInScope('file:///ws/f/sub/b.feature', 'folder', bases)).toBe(true);
    expect(isInScope('file:///ws/g/b.feature', 'folder', bases)).toBe(false);
    expect(isInScope('file:///ws/g/b.feature', 'workspace', bases)).toBe(true);
    expect(isInScope('file:///elsewhere/b.feature', 'workspace', bases)).toBe(false);
    expect(isInScope('file:///ws/f/b.feature', 'file', bases)).toBe(false);
  });
});

describe('scope watching outside the workspace', () => {
  it('watches nothing extra when a workspace folder contains the anchor', () => {
    const bases = scopeBases('file:///ws/f/a.feature', ['file:///ws']);
    expect(scopeWatchPattern('file', bases)).toBeUndefined();
    expect(scopeWatchPattern('folder', bases)).toBeUndefined();
  });

  it('watches the anchor file or its folder tree when no workspace folder contains it', () => {
    const bases = scopeBases('file:///elsewhere/f/a.feature', ['file:///ws']);
    expect(scopeWatchPattern('file', bases)).toEqual({ base: 'file:///elsewhere/f', pattern: 'a.feature' });
    expect(scopeWatchPattern('folder', bases)).toEqual({ base: 'file:///elsewhere/f', pattern: '**/*.feature' });
  });
});

function chainGraph(): BehaviorGraph {
  // root -> a -> (b, c) ; b -> d
  const node = (id: string, parentId: string | null, childIds: string[]): GraphNode => ({
    id,
    parentId,
    depth: 0,
    pathIds: [],
    pathCount: 0,
    locations: [],
    ends: [],
    childIds,
  });
  return {
    rootId: 'root',
    nodes: [node('root', null, ['a']), node('a', 'root', ['b', 'c']), node('b', 'a', ['d']), node('c', 'a', []), node('d', 'b', [])],
    edges: [],
    paths: [],
  };
}

describe('progressive expansion', () => {
  const none = { expanded: new Set<string>(), collapsed: new Set<string>() };

  it('shows everything within the budget', () => {
    expect([...computeVisible(chainGraph(), 10, none).nodeIds].sort()).toEqual(['a', 'b', 'c', 'd', 'root']);
  });

  it('hides all children of a node together when the budget runs out, and counts what is hidden', () => {
    const visible = computeVisible(chainGraph(), 3, none);
    expect([...visible.nodeIds].sort()).toEqual(['a', 'root']);
    expect(visible.hiddenDescendants.get('a')).toBe(3);
  });

  it('lets the user expand past the budget or collapse a branch', () => {
    expect([...computeVisible(chainGraph(), 3, { expanded: new Set(['a']), collapsed: new Set() }).nodeIds].sort()).toEqual([
      'a',
      'b',
      'c',
      'root',
    ]);
    const collapsed = computeVisible(chainGraph(), 10, { expanded: new Set(), collapsed: new Set(['b']) });
    expect(collapsed.nodeIds.has('d')).toBe(false);
    expect(collapsed.hiddenDescendants.get('b')).toBe(1);
  });

  it('finds the ancestors to expand to reveal a node', () => {
    expect([...ancestorsToExpand(chainGraph(), ['d'])].sort()).toEqual(['a', 'b', 'root']);
  });
});

describe('webview message validation', () => {
  it('accepts well-formed messages', () => {
    expect(parsePreviewMessage({ type: 'reveal', line: 3 })).toEqual({ type: 'reveal', line: 3 });
    expect(parseGraphMessage({ type: 'setScope', scope: 'folder' })).toEqual({ type: 'setScope', scope: 'folder' });
    expect(parseGraphMessage({ type: 'reveal', uri: URI, line: 1 })).toEqual({ type: 'reveal', uri: URI, line: 1 });
  });

  it('rejects malformed or unknown messages', () => {
    for (const bad of [null, 'x', [], { type: 'reveal', line: 0 }, { type: 'reveal', line: 1.5 }, { type: 'reveal', line: '2' }, { type: 'eval' }]) {
      expect(parsePreviewMessage(bad)).toBeUndefined();
    }
    for (const bad of [
      { type: 'setScope', scope: 'everything' },
      { type: 'reveal', uri: 3, line: 1 },
      { type: 'setTagFilter', expression: 'x'.repeat(5000) },
      { type: 'toggleRow' },
    ]) {
      expect(parseGraphMessage(bad)).toBeUndefined();
    }
  });
});
