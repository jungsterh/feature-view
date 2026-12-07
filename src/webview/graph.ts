// Behavior graph webview. Renders the graph sent by the extension host with
// Cytoscape + dagre, left to right. All source text goes into the DOM as text,
// never as HTML.

import cytoscape, { type Core, type ElementDefinition, type NodeSingular } from 'cytoscape';
import dagre from 'cytoscape-dagre';
import type { ExampleRowRef, GraphNode, PathEnd } from '../core/graph';
import { stepTypeLabel, type SourceLocation, type StepArgument } from '../core/model';
import { ancestorsToExpand, computeVisible, type VisibleGraph } from '../core/visible';
import type { GraphHighlight, GraphToHost, GraphUpdate, ScopeKind } from '../shared/protocol';

declare function acquireVsCodeApi(): {
  postMessage(message: GraphToHost): void;
  getState(): unknown;
  setState(state: unknown): void;
};

/** What the webview remembers while it lives and across reloads of its HTML. */
interface ViewState {
  legendHidden?: boolean;
}

cytoscape.use(dagre);
const vscode = acquireVsCodeApi();

// ---------- State ----------

let update: GraphUpdate | undefined;
let nodesById = new Map<string, GraphNode>();
let visible: VisibleGraph = { nodeIds: new Set(), hiddenDescendants: new Map() };
const expanded = new Set<string>();
const collapsed = new Set<string>();
let selectedId: string | undefined;
let highlightedPathId = '';
let searchText = '';
let lastScope: ScopeKind | undefined;
let focusAfterLayout: string | undefined;
let firstRender = true;

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.5;

// ---------- DOM ----------

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { className?: string; text?: string; title?: string; attrs?: Record<string, string> } = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.className) element.className = props.className;
  if (props.text !== undefined) element.textContent = props.text;
  if (props.title) element.title = props.title;
  for (const [name, value] of Object.entries(props.attrs ?? {})) element.setAttribute(name, value);
  for (const child of children) element.append(child);
  return element;
}

function button(text: string, onClick: () => void, title?: string, className = 'fv-button'): HTMLButtonElement {
  const result = el('button', { className, text, title, attrs: { type: 'button', ...(title ? { 'aria-label': title } : {}) } });
  result.addEventListener('click', onClick);
  return result;
}

function badge(text: string, variant: 'outline' | 'secondary' = 'secondary'): HTMLSpanElement {
  return el('span', { className: `fv-badge fv-badge-${variant}`, text });
}

const app = document.getElementById('app')!;
const scopeSelect = el('select', { className: 'fv-select', attrs: { 'aria-label': 'Scope', id: 'scope' } });
const tagInput = el('input', {
  className: 'fv-input',
  attrs: { type: 'text', id: 'tags', placeholder: '@smoke and not @wip', 'aria-label': 'Tag filter (Cucumber tag expression)', spellcheck: 'false' },
});
const tagError = el('span', { className: 'fv-error-text', attrs: { role: 'status' } });
const searchInput = el('input', { className: 'fv-input', attrs: { type: 'search', id: 'search', placeholder: 'Find steps', 'aria-label': 'Find steps' } });
const searchStatus = el('span', { className: 'fv-field', attrs: { role: 'status' } });
const pathSelect = el('select', { className: 'fv-select', attrs: { 'aria-label': 'Highlight a scenario', id: 'path' } });
const zoomLevel = el('span', { className: 'fv-zoom-level', attrs: { 'aria-live': 'polite' } });
const warnings = el('div', { className: 'fv-warnings' });
const status = el('div', { className: 'fv-status', attrs: { role: 'status' } });
const cyContainer = el('div', {
  className: 'fv-cy',
  attrs: {
    tabindex: '0',
    role: 'application',
    'aria-label':
      'Behavior graph, read left to right. Scroll to move, Ctrl and scroll to zoom. Arrow keys move between steps, Enter opens the source, plus and minus expand or collapse.',
  },
});
const details = el('aside', { className: 'fv-details', attrs: { 'aria-live': 'polite' } });

// The legend floats over the graph's corner and can be hidden and brought back.
// Its samples are drawn like the graph's nodes (see drawSwatches), so they match.

/** Node borders, shared by the graph style and the legend samples. Dash patterns are Cytoscape's. */
const BORDERS = {
  template: { style: 'dashed', width: 2, dash: [4, 2] },
  end: { style: 'double', width: 5, dash: [] },
  hidden: { style: 'dotted', width: 2, dash: [1, 1] },
} as const;
type SwatchKind = keyof typeof BORDERS;
const legendSwatches: Array<{ canvas: HTMLCanvasElement; kind: SwatchKind }> = [];
const legendHide = button('×', () => setLegendHidden(true), 'Hide the legend', 'fv-button fv-button-ghost fv-legend-close');
const legend = el(
  'div',
  { className: 'fv-legend-overlay', attrs: { role: 'region', 'aria-label': 'Legend' } },
  el('div', { className: 'fv-legend-head' }, el('span', { className: 'fv-eyebrow', text: 'Legend' }), legendHide),
  el(
    'div',
    { className: 'fv-legend' },
    legendItem('template', 'Outline step with placeholders'),
    legendItem('end', 'A scenario ends here'),
    legendItem('hidden', 'Later steps hidden; double-click to show')
  )
);
const legendShow = button('Legend', () => setLegendHidden(false), 'Show the legend', 'fv-button fv-button-sm fv-legend-show');

function viewState(): ViewState {
  const state = vscode.getState();
  return state && typeof state === 'object' ? (state as ViewState) : {};
}

function setLegendHidden(hidden: boolean, moveFocus = true): void {
  legend.hidden = hidden;
  legendShow.hidden = !hidden;
  vscode.setState({ ...viewState(), legendHidden: hidden });
  if (moveFocus) (hidden ? legendShow : legendHide).focus();
}
setLegendHidden(viewState().legendHidden === true, false);

app.append(
  el(
    'header',
    { className: 'fv-toolbar' },
    el('label', { className: 'fv-field' }, 'Scope', scopeSelect),
    el('label', { className: 'fv-field' }, 'Tags', tagInput),
    tagError,
    el('label', { className: 'fv-field' }, 'Find', searchInput),
    searchStatus,
    el('label', { className: 'fv-field' }, 'Scenario', pathSelect),
    el('span', { className: 'fv-spacer' }),
    el(
      'span',
      { className: 'fv-toolbar-group' },
      button('−', () => zoomBy(1 / 1.2), 'Zoom out', 'fv-button fv-button-ghost fv-button-icon'),
      zoomLevel,
      button('+', () => zoomBy(1.2), 'Zoom in', 'fv-button fv-button-ghost fv-button-icon')
    ),
    button('Start', () => showStart(), 'Go back to the start of the graph'),
    button('Fit', () => fitAll(), 'Fit the whole graph in view'),
    button('Reset', resetExpansion, 'Reset expanded and collapsed steps', 'fv-button fv-button-ghost')
  ),
  warnings,
  el('div', { className: 'fv-main' }, el('div', { className: 'fv-canvas' }, cyContainer, legend, legendShow), details),
  status
);

scopeSelect.addEventListener('change', () => {
  vscode.postMessage({ type: 'setScope', scope: scopeSelect.value as ScopeKind });
});
let tagTimer: ReturnType<typeof setTimeout> | undefined;
tagInput.addEventListener('input', () => {
  clearTimeout(tagTimer);
  tagTimer = setTimeout(() => vscode.postMessage({ type: 'setTagFilter', expression: tagInput.value }), 400);
});
searchInput.addEventListener('input', () => {
  searchText = searchInput.value.trim().toLowerCase();
  applyHighlights();
});
pathSelect.addEventListener('change', () => {
  highlightPath(pathSelect.value);
});

// ---------- Cytoscape ----------

const cy: Core = cytoscape({
  container: cyContainer,
  minZoom: MIN_ZOOM,
  maxZoom: MAX_ZOOM,
  // The wheel scrolls; zooming is Ctrl+wheel (see below) or the toolbar.
  userZoomingEnabled: false,
  userPanningEnabled: true,
  boxSelectionEnabled: false,
  autoungrabify: true,
});

// Cytoscape cancels the browser's default pointer handling, so a click would
// not focus the graph and arrow keys would go nowhere. Focus it explicitly.
cyContainer.addEventListener('pointerdown', () => cyContainer.focus({ preventScroll: true }), { capture: true });

cy.on('tap', 'node', (event) => select(event.target.id()));
cy.on('dbltap', 'node', (event) => toggleExpansion(event.target.id()));
cy.on('tap', (event) => {
  if (event.target === cy) select(undefined);
});
cy.on('zoom', () => {
  zoomLevel.textContent = `${Math.round(cy.zoom() * 100)}%`;
});

// Scroll like a document: the wheel pans (Shift for sideways); Ctrl/⌘ + wheel
// or a trackpad pinch zooms around the pointer.
cyContainer.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? cy.height() : 1;
    if (event.ctrlKey || event.metaKey) {
      const box = cyContainer.getBoundingClientRect();
      // About 10% per wheel notch (120 units); smooth for trackpad pinches.
      const level = clamp(cy.zoom() * Math.exp(-event.deltaY * scale * 0.0008), MIN_ZOOM, MAX_ZOOM);
      cy.zoom({ level, renderedPosition: { x: event.clientX - box.left, y: event.clientY - box.top } });
      return;
    }
    const dx = (event.shiftKey ? event.deltaY : event.deltaX) * scale;
    const dy = (event.shiftKey ? 0 : event.deltaY) * scale;
    cy.panBy({ x: -dx, y: -dy });
  },
  { passive: false }
);

function themeColors() {
  const style = getComputedStyle(document.body);
  const read = (name: string, fallback: string) => toRgb(style.getPropertyValue(name).trim() || fallback);
  return {
    fg: read('--vscode-editor-foreground', '#cccccc'),
    bg: read('--vscode-editor-background', '#1e1e1e'),
    card: read('--fv-card', '#252526'),
    border: read('--fv-border', '#454545'),
    accent: read('--vscode-focusBorder', '#007fd4'),
    template: read('--fv-value', '#4daafc'),
    match: read('--vscode-charts-orange', '#d18616'),
    path: read('--vscode-charts-blue', '#3794ff'),
    muted: read('--vscode-descriptionForeground', '#999999'),
  };
}

/** Normalize any CSS color (themes use #RRGGBBAA and color-mix) to rgb() for Cytoscape. */
function toRgb(color: string): string {
  const probe = document.createElement('span');
  probe.style.color = color;
  document.body.append(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const match = /(\d*\.?\d+)[,\s]+(\d*\.?\d+)[,\s]+(\d*\.?\d+)(?:[,\s/]+(\d*\.?\d+))?/.exec(computed);
  if (!match) return color;
  // color-mix() computes to `color(srgb r g b)` with channels from 0 to 1.
  const unit = computed.startsWith('color(') ? 255 : 1;
  const [r, g, b] = [match[1], match[2], match[3]].map((value) => Math.round(Number(value) * unit));
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  if (alpha >= 1) return `rgb(${r}, ${g}, ${b})`;
  // Blend translucent colors onto the editor background, as the page would show them.
  const bg = /(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(getComputedStyle(document.body).backgroundColor) ?? ['', '30', '30', '30'];
  const mix = (value: number, under: string) => Math.round(value * alpha + Number(under) * (1 - alpha));
  return `rgb(${mix(r, bg[1])}, ${mix(g, bg[2])}, ${mix(b, bg[3])})`;
}

function applyStyle(): void {
  const c = themeColors();
  cy.style([
    {
      selector: 'node',
      style: {
        shape: 'round-rectangle',
        'background-color': c.card,
        'border-width': 1,
        'border-color': c.border,
        color: c.fg,
        label: 'data(label)',
        'font-size': 12,
        'font-family': getComputedStyle(document.body).fontFamily || 'sans-serif',
        'text-wrap': 'wrap',
        'text-max-width': '220px',
        'text-valign': 'center',
        'text-halign': 'center',
        'line-height': 1.35,
        width: 'label',
        height: 'label',
        padding: '10px',
      },
    },
    { selector: 'node.root', style: { shape: 'round-rectangle', 'font-weight': 'bold', 'background-color': c.bg } },
    { selector: 'node.template', style: { 'border-style': BORDERS.template.style, 'border-color': c.template, 'border-width': BORDERS.template.width } },
    { selector: 'node.end', style: { 'border-style': BORDERS.end.style, 'border-width': BORDERS.end.width, 'border-color': c.fg } },
    { selector: 'node.template.end', style: { 'border-color': c.template } },
    { selector: 'node.collapsed', style: { 'background-color': c.bg, 'border-style': BORDERS.hidden.style, 'border-width': BORDERS.hidden.width, 'border-color': c.muted } },
    { selector: 'node.match', style: { 'border-color': c.match, 'border-width': 3 } },
    { selector: 'node.on-path', style: { 'border-color': c.path, 'border-width': 3 } },
    { selector: 'node:selected', style: { 'border-color': c.accent, 'border-width': 3, 'border-style': 'solid' } },
    { selector: '.dim', style: { opacity: 0.3 } },
    {
      selector: 'edge',
      style: {
        width: 'data(width)',
        'line-color': c.muted,
        'target-arrow-color': c.muted,
        'target-arrow-shape': 'triangle',
        'arrow-scale': 0.8,
        'curve-style': 'taxi',
        'taxi-direction': 'rightward',
        // A fixed distance from the source, not a share of each edge's length: all
        // edges leaving one step then turn at the same x and share one trunk.
        'taxi-turn': '35px',
        'taxi-turn-min-distance': '5px',
        label: 'data(label)',
        'font-size': 10,
        color: c.muted,
        'text-background-color': c.bg,
        'text-background-opacity': 1,
        'text-background-padding': '2px',
        'text-background-shape': 'roundrectangle',
      },
    },
    // Drawn above the shared trunk, so a highlighted path is not hidden under its siblings.
    { selector: 'edge.on-path', style: { 'line-color': c.path, 'target-arrow-color': c.path, 'z-index': 10 } },
  ]);
  drawSwatches(c);
}

new MutationObserver(applyStyle).observe(document.body, { attributes: true, attributeFilter: ['class'] });
applyStyle();

// ---------- Rendering ----------

function nodeLabel(node: GraphNode): string {
  if (!node.step) {
    return `Start\n${plural(node.pathCount, 'path')}`;
  }
  let text = `${stepTypeLabel[node.step.type]} ${truncate(node.step.text, 90)}`;
  if (node.step.argument?.kind === 'dataTable') text += '\n[table]';
  if (node.step.argument?.kind === 'docString') text += '\n[doc string]';
  const hidden = visible.hiddenDescendants.get(node.id);
  if (hidden) text += `\n+${hidden} hidden →`;
  return text;
}

function render(): void {
  if (!update) return;
  const graph = update.graph;
  visible = computeVisible(graph, update.maxNodes, { expanded, collapsed });

  const elements: ElementDefinition[] = [];
  for (const id of visible.nodeIds) {
    const node = nodesById.get(id)!;
    const classes = [
      node.step ? '' : 'root',
      node.step?.template ? 'template' : '',
      node.ends.length > 0 ? 'end' : '',
      visible.hiddenDescendants.has(id) ? 'collapsed' : '',
    ].filter(Boolean);
    elements.push({ group: 'nodes', data: { id, label: nodeLabel(node) }, classes: classes.join(' ') });
  }
  const maxCount = Math.max(1, ...graph.edges.map((edge) => edge.pathCount));
  for (const edge of graph.edges) {
    if (visible.nodeIds.has(edge.source) && visible.nodeIds.has(edge.target)) {
      elements.push({
        group: 'edges',
        data: {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          label: edge.pathCount > 1 ? String(edge.pathCount) : '',
          width: 1 + 2.5 * (edge.pathCount / maxCount),
        },
      });
    }
  }

  const zoom = cy.zoom();
  cy.batch(() => {
    cy.elements().remove();
    cy.add(elements);
  });
  cy.layout({ name: 'dagre', rankDir: 'LR', nodeSep: 18, rankSep: 70, edgeSep: 10, fit: false, animate: false } as cytoscape.LayoutOptions).run();

  const focus = focusAfterLayout;
  focusAfterLayout = undefined;
  if (firstRender) {
    firstRender = false;
    showStart(1);
  } else if (focus && cy.getElementById(focus).nonempty()) {
    cy.zoom(zoom);
    // A highlighted path is shown whole when it fits; otherwise its end step is centred.
    const pathNodes = highlightedPathId
      ? cy.nodes().filter((element) => nodesById.get(element.id())?.pathIds.includes(highlightedPathId) ?? false)
      : cy.collection();
    const target = cy.getElementById(focus) as NodeSingular;
    if (pathNodes.nonempty() && pathNodes.renderedBoundingBox().w < cy.width() - 48) {
      cy.center(pathNodes);
    } else if (pathNodes.nonempty()) {
      // Too wide: the end step at the right edge, so the steps leading to it stay in view.
      const box = target.renderedBoundingBox();
      cy.panBy({ x: cy.width() - 24 - box.x2, y: cy.height() / 2 - (box.y1 + box.y2) / 2 });
    } else {
      cy.center(target);
    }
  } else {
    showStart(zoom);
  }
  if (selectedId && cy.getElementById(selectedId).nonempty()) {
    cy.getElementById(selectedId).select();
  }
  applyHighlights();
  renderStatus();
}

/**
 * Show the beginning of the graph at a readable zoom: Start at the left edge,
 * the whole graph centred vertically when it fits, otherwise Start centred.
 * The rest is reached by scrolling.
 */
function showStart(level = Math.max(cy.zoom(), 0.8)): void {
  if (cy.elements().empty()) return;
  cy.zoom(clamp(level, MIN_ZOOM, MAX_ZOOM));
  const box = cy.elements().renderedBoundingBox();
  const margin = 24;
  let dy = (cy.height() - box.h) / 2 - box.y1;
  const root = cy.getElementById(update?.graph.rootId ?? 'root');
  if (box.h + 2 * margin > cy.height() && root.nonempty()) {
    dy = cy.height() / 2 - root.renderedPosition().y;
  }
  cy.panBy({ x: margin - box.x1, y: dy });
  zoomLevel.textContent = `${Math.round(cy.zoom() * 100)}%`;
}

function fitAll(): void {
  cy.fit(undefined, 24);
  if (cy.zoom() > 1.2) {
    cy.zoom(1.2);
    cy.center();
  }
}

function zoomBy(factor: number): void {
  cy.zoom({ level: clamp(cy.zoom() * factor, MIN_ZOOM, MAX_ZOOM), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
}

new ResizeObserver(() => cy.resize()).observe(cyContainer);

function applyHighlights(): void {
  if (!update) return;
  let matches = 0;
  let hiddenMatches = 0;
  const pathNodeIds = new Set<string>();
  if (highlightedPathId) {
    for (const node of update.graph.nodes) {
      if (node.pathIds.includes(highlightedPathId)) pathNodeIds.add(node.id);
    }
  }
  cy.batch(() => {
    cy.elements().removeClass('match on-path dim');
    for (const node of update!.graph.nodes) {
      const isMatch = searchText !== '' && matchesSearch(node);
      if (isMatch) {
        if (visible.nodeIds.has(node.id)) matches++;
        else hiddenMatches++;
      }
      const element = cy.getElementById(node.id);
      if (element.empty()) continue;
      if (isMatch) element.addClass('match');
      if (pathNodeIds.has(node.id)) element.addClass('on-path');
      if (highlightedPathId && !pathNodeIds.has(node.id)) element.addClass('dim');
    }
    if (highlightedPathId) {
      cy.edges().forEach((edge) => {
        if (pathNodeIds.has(edge.source().id()) && pathNodeIds.has(edge.target().id())) edge.addClass('on-path');
        else edge.addClass('dim');
      });
    }
  });
  searchStatus.replaceChildren();
  if (searchText) {
    searchStatus.append(`${plural(matches + hiddenMatches, 'match', 'matches')}${hiddenMatches ? ` (${hiddenMatches} hidden)` : ''}`);
    if (hiddenMatches) searchStatus.append(button('Show', revealMatches, 'Expand steps to show every match', 'fv-button fv-button-sm'));
  }
}

function matchesSearch(node: GraphNode): boolean {
  if (!node.step) return false;
  if (node.step.text.toLowerCase().includes(searchText)) return true;
  const argument = node.step.argument;
  if (argument?.kind === 'dataTable') return argument.rows.some((row) => row.some((cell) => cell.toLowerCase().includes(searchText)));
  if (argument?.kind === 'docString') return argument.content.toLowerCase().includes(searchText);
  return false;
}

function revealMatches(): void {
  if (!update) return;
  expandToShow(update.graph.nodes.filter(matchesSearch).map((node) => node.id));
  render();
}

function expandToShow(ids: string[]): void {
  if (!update) return;
  for (const id of ancestorsToExpand(update.graph, ids)) {
    expanded.add(id);
    collapsed.delete(id);
  }
}

function highlightPath(pathId: string): void {
  highlightedPathId = pathId;
  const summary = update?.graph.paths.find((path) => path.id === pathId);
  if (summary) {
    expandToShow([summary.endNodeId]);
    focusAfterLayout = summary.endNodeId;
    selectedId = summary.endNodeId;
    render();
    renderDetails();
  } else {
    applyHighlights();
  }
}

function renderStatus(): void {
  if (!update) return;
  const graph = update.graph;
  const stepNodes = graph.nodes.length - 1;
  const shownSteps = visible.nodeIds.size - 1;
  status.replaceChildren(
    `${update.scopeLabel} · ${plural(update.fileCount, 'file')} · ${plural(graph.paths.length, 'path')} · ${plural(stepNodes, 'step')}` +
      (shownSteps < stepNodes ? ` (${shownSteps} shown)` : '') +
      ' · Scroll to move, Ctrl+scroll to zoom · Shows specified paths only, not runtime behavior.'
  );
}

function renderToolbar(): void {
  if (!update) return;
  const labels: Record<ScopeKind, string> = { file: 'This file', folder: 'This folder', workspace: 'Workspace folder' };
  scopeSelect.replaceChildren(
    ...update.availableScopes.map((scope) => {
      const option = el('option', { text: labels[scope], attrs: { value: scope } });
      option.selected = scope === update!.scope;
      return option;
    })
  );
  if (document.activeElement !== tagInput) tagInput.value = update.tagExpression;
  tagError.textContent = update.tagError ? `Invalid tag expression: ${update.tagError}` : '';
  tagInput.setAttribute('aria-invalid', update.tagError ? 'true' : 'false');

  if (!update.graph.paths.some((path) => path.id === highlightedPathId)) highlightedPathId = '';
  const options = [el('option', { text: 'None', attrs: { value: '' } })];
  for (const path of update.graph.paths) {
    const kind = path.kind === 'template' ? ' (outline)' : path.kind === 'exampleRow' ? ' (example)' : '';
    const option = el('option', { text: `${path.name || '(unnamed)'}${kind}`, title: `${path.featureName}${path.ruleName ? ` › ${path.ruleName}` : ''}`, attrs: { value: path.id } });
    option.selected = path.id === highlightedPathId;
    options.push(option);
  }
  pathSelect.replaceChildren(...options);

  warnings.replaceChildren();
  if (update.skipped.length > 0) {
    const list = el('ul');
    for (const file of update.skipped) {
      const item = el('li');
      if (file.uri) item.append(button(file.label, () => reveal({ uri: file.uri, line: file.line ?? 1 }), 'Open the file', 'fv-link'));
      else item.append(el('strong', { text: file.label }));
      item.append(`: ${file.message}`);
      list.append(item);
    }
    warnings.append(
      el('div', { className: 'fv-alert fv-alert-warning', attrs: { role: 'alert' } }, el('div', { className: 'fv-alert-title', text: 'Some files are left out of this graph' }), list)
    );
  }
}

// ---------- Selection and details ----------

/** A selection by the user (click or keyboard); a step also shows in the preview. */
function select(id: string | undefined): void {
  selectedId = id;
  cy.nodes().unselect();
  if (id) cy.getElementById(id).select();
  renderDetails();
  if (id && nodesById.get(id)?.step) vscode.postMessage({ type: 'selectNode', nodeId: id });
}

function section(title: string, ...children: Array<Node | string>): HTMLElement {
  return el('section', { className: 'fv-section' }, el('div', { className: 'fv-eyebrow', text: title }), ...children);
}

function renderDetails(): void {
  details.replaceChildren();
  const node = selectedId ? nodesById.get(selectedId) : undefined;
  if (!update || !node) {
    details.append(el('p', { className: 'fv-muted', text: 'Select a step to see where it is written and which scenarios pass through it.' }));
    return;
  }

  if (node.step) {
    const heading = el('h2');
    heading.append(el('span', { className: 'fv-step-keyword', text: stepTypeLabel[node.step.type] }), ` ${node.step.text}`);
    details.append(heading);
    const stats = el('div', { className: 'fv-stat' }, badge(plural(node.pathCount, 'path')));
    if (node.step.template) stats.append(badge('Outline template', 'outline'));
    if (node.ends.length > 0) stats.append(badge(`${plural(node.ends.length, 'scenario')} ${node.ends.length === 1 ? 'ends' : 'end'} here`, 'outline'));
    details.append(stats);
    if (node.step.argument) details.append(renderArgument(node.step.argument));
  } else {
    details.append(el('h2', { text: 'Start' }), el('div', { className: 'fv-stat' }, badge(plural(node.pathCount, 'path'))));
  }

  const hidden = visible.hiddenDescendants.get(node.id);
  if (hidden) details.append(el('div', {}, button(`Show ${hidden} hidden steps`, () => toggleExpansion(node.id))));
  else if (node.childIds.length > 0 && node.step) details.append(el('div', {}, button('Hide later steps', () => toggleExpansion(node.id), undefined, 'fv-button fv-button-sm')));

  if (node.locations.length > 0) details.append(section('Written at', locationList(node.locations)));

  for (const end of node.ends) details.append(renderEnd(end));

  const through = update.graph.paths.filter((path) => node.pathIds.includes(path.id));
  if (through.length > 0) {
    const list = el('ul');
    for (const path of through.slice(0, 100)) {
      list.append(
        el(
          'li',
          {},
          button(
            path.name || '(unnamed)',
            () => {
              pathSelect.value = path.id;
              highlightPath(path.id);
            },
            'Highlight this path',
            'fv-link'
          )
        )
      );
    }
    if (through.length > 100) list.append(el('li', { className: 'fv-muted', text: `and ${through.length - 100} more` }));
    details.append(section('Scenarios through this step', list));
  }
}

function legendItem(kind: SwatchKind, text: string): HTMLElement {
  const canvas = el('canvas', { className: 'fv-swatch', attrs: { 'aria-hidden': 'true' } });
  legendSwatches.push({ canvas, kind });
  return el('div', { className: 'fv-legend-item' }, canvas, text);
}

/** Draw each legend sample as the graph draws that node: same fill, border color, width and dash. */
function drawSwatches(c: ReturnType<typeof themeColors>): void {
  const ratio = window.devicePixelRatio || 1;
  const look: Record<SwatchKind, { fill: string; stroke: string }> = {
    template: { fill: c.card, stroke: c.template },
    end: { fill: c.card, stroke: c.fg },
    hidden: { fill: c.bg, stroke: c.muted },
  };
  for (const { canvas, kind } of legendSwatches) {
    const width = canvas.clientWidth || 26;
    const height = canvas.clientHeight || 16;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d');
    if (!context) continue;
    const border = BORDERS[kind];
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const inset = border.width / 2;
    context.beginPath();
    context.roundRect(inset, inset, width - border.width, height - border.width, 4);
    context.fillStyle = look[kind].fill;
    context.fill();
    context.lineWidth = border.width;
    context.setLineDash([...border.dash]);
    context.strokeStyle = look[kind].stroke;
    context.stroke();
    if (border.style === 'double') {
      // As Cytoscape does: cut the middle third out of a full-width stroke.
      context.lineWidth = border.width / 3;
      context.globalCompositeOperation = 'destination-out';
      context.stroke();
      context.globalCompositeOperation = 'source-over';
    }
  }
}

function renderEnd(end: PathEnd): HTMLElement {
  const kind = end.kind === 'template' ? 'Outline ends here' : end.kind === 'exampleRow' ? 'Example ends here' : 'Scenario ends here';
  const title = el('div', {}, button(end.name || '(unnamed)', () => reveal(end.location), 'Open in source', 'fv-link'), el('span', { className: 'fv-muted', text: ` · ${end.featureName}` }));
  if (!end.exampleRows) return section(kind, title);
  if (end.exampleRows.length === 0) {
    return section(kind, title, el('p', { className: 'fv-muted', text: 'No example rows, or none pass the tag filter.' }));
  }
  return section(`${kind} · ${plural(end.exampleRows.length, 'example')}`, title, ...end.exampleRows.map(renderExampleRow));
}

/** An example row as the scenario it stands for, not as a table row. */
function renderExampleRow(row: ExampleRowRef): HTMLElement {
  const steps = el('ol', { className: 'fv-steps' });
  for (const step of row.steps) {
    const text = el('span', { className: 'fv-step-text', text: step.text });
    if (step.argument) text.append(renderArgument(step.argument));
    steps.append(el('li', { className: 'fv-step' }, el('span', { className: 'fv-step-keyword', text: stepTypeLabel[step.type] }), text));
  }
  const values = el('div', { className: 'fv-tags' });
  row.header.forEach((name, index) => values.append(badge(`${name}: ${row.values[index] ?? ''}`)));
  for (const tag of row.tags) values.append(badge(tag, 'outline'));
  return el(
    'div',
    { className: 'fv-row' },
    el(
      'div',
      { className: 'fv-row-head' },
      button(row.name || `Line ${row.location.line}`, () => reveal(row.location), 'Open the example row in source', 'fv-link fv-row-title'),
      button(row.expanded ? 'Hide path' : 'Show path', () => vscode.postMessage({ type: 'toggleRow', pathId: row.pathId }), 'Show this example as its own path in the graph', 'fv-button fv-button-sm')
    ),
    steps,
    values
  );
}

function renderArgument(argument: StepArgument): HTMLElement {
  if (argument.kind === 'docString') {
    const wrapper = el('div', { className: 'fv-docstring' });
    if (argument.mediaType) wrapper.append(el('span', { className: 'fv-docstring-type', text: argument.mediaType }));
    wrapper.append(el('pre', { text: argument.content }));
    return wrapper;
  }
  const table = el('table', { className: 'fv-table' });
  for (const row of argument.rows) table.append(el('tr', {}, ...row.map((cell) => el('td', { text: cell }))));
  return el('div', { className: 'fv-table-wrap' }, table);
}

function locationList(locations: SourceLocation[]): HTMLUListElement {
  const list = el('ul');
  for (const location of locations) {
    const label = `${update?.fileLabels[location.uri] ?? location.uri}:${location.line}`;
    list.append(el('li', {}, button(label, () => reveal(location), 'Open in source', 'fv-link')));
  }
  return list;
}

function reveal(location: SourceLocation): void {
  vscode.postMessage({ type: 'reveal', uri: location.uri, line: location.line });
}

// ---------- Expansion ----------

function toggleExpansion(id: string): void {
  const node = nodesById.get(id);
  if (!node || node.childIds.length === 0) return;
  if (visible.hiddenDescendants.has(id)) {
    collapsed.delete(id);
    expanded.add(id);
  } else {
    expanded.delete(id);
    collapsed.add(id);
  }
  focusAfterLayout = id;
  selectedId = id;
  render();
  renderDetails();
}

function resetExpansion(): void {
  expanded.clear();
  collapsed.clear();
  render();
  renderDetails();
}

// ---------- Keyboard (graph reads left to right) ----------

// Listen on the document: after VS Code re-focuses the webview, focus may sit
// on the body rather than the graph. Keys typed into the toolbar are left alone.
document.addEventListener('keydown', (event) => {
  if (!update || event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target as Element;
  if (target !== cyContainer && target !== document.body && target !== document.documentElement) return;
  const current = selectedId ? nodesById.get(selectedId) : undefined;
  const visibleChildren = (node: GraphNode) => node.childIds.filter((id) => visible.nodeIds.has(id));
  let next: string | undefined;
  switch (event.key) {
    case 'ArrowRight':
      next = current ? visibleChildren(current)[0] : update.graph.rootId;
      break;
    case 'ArrowLeft':
      next = current?.parentId ?? undefined;
      break;
    case 'ArrowUp':
    case 'ArrowDown': {
      if (!current?.parentId) break;
      const siblings = visibleChildren(nodesById.get(current.parentId)!);
      const index = siblings.indexOf(current.id) + (event.key === 'ArrowDown' ? 1 : -1);
      next = siblings[clamp(index, 0, siblings.length - 1)];
      break;
    }
    case 'Enter':
      if (current?.locations[0]) reveal(current.locations[0]);
      event.preventDefault();
      return;
    case '+':
    case '=':
    case '-':
      if (current) {
        const isHidden = visible.hiddenDescendants.has(current.id);
        if ((event.key === '-') !== isHidden) toggleExpansion(current.id);
      }
      event.preventDefault();
      return;
    default:
      return;
  }
  event.preventDefault();
  if (next) {
    select(next);
    const element = cy.getElementById(next) as NodeSingular;
    if (element.nonempty() && !isInView(element)) cy.center(element);
  }
});

function isInView(node: NodeSingular): boolean {
  const box = node.renderedBoundingBox();
  return box.x1 >= 0 && box.y1 >= 0 && box.x2 <= cy.width() && box.y2 <= cy.height();
}

// ---------- Messages ----------

window.addEventListener('message', (event: MessageEvent<GraphUpdate | GraphHighlight>) => {
  const message = event.data;
  // A scenario selected in the preview: highlight its path ('' clears).
  if (message?.type === 'highlightPath' && typeof message.pathId === 'string') {
    if (message.pathId === highlightedPathId) return;
    pathSelect.value = message.pathId;
    highlightPath(message.pathId);
    return;
  }
  if (message?.type !== 'graph' || !message.graph || !Array.isArray(message.graph.nodes)) return;
  if (lastScope !== undefined && lastScope !== message.scope) {
    expanded.clear();
    collapsed.clear();
    firstRender = true;
  }
  lastScope = message.scope;
  update = message;
  nodesById = new Map(message.graph.nodes.map((node) => [node.id, node]));
  if (selectedId && !nodesById.has(selectedId)) selectedId = undefined;
  renderToolbar();
  render();
  renderDetails();
});

// ---------- Helpers ----------

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

vscode.postMessage({ type: 'ready' });
