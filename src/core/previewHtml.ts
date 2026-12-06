// Render a parsed feature as read-only HTML. Every source string is escaped. Pure.
// Outlines are shown as one readable scenario per example row, with the
// template and its table on a second tab.

import type { Background, Examples, Pickle, PickleStep, Rule, Scenario, Step, TableRow, Tag } from '@cucumber/messages';
import { escapeHtml } from './escape';
import { fillSegments } from './fill';
import { isOutline, type ParsedFeature } from './gherkin';

interface RenderContext {
  language: string;
  /** Compiled pickle for each example row, by row id. */
  pickleByRow: Map<string, Pickle>;
}

export function renderPreviewBody(parsed: ParsedFeature): string {
  if (parsed.errors.length > 0 || !parsed.document) {
    return renderErrors(parsed);
  }
  const feature = parsed.document.feature;
  if (!feature) {
    return '<p class="fv-muted">This file has no Feature.</p>';
  }
  const context: RenderContext = { language: feature.language, pickleByRow: new Map() };
  for (const pickle of parsed.pickles) {
    const rowId = pickle.astNodeIds[1];
    if (rowId) {
      context.pickleByRow.set(rowId, pickle);
    }
  }

  const parts: string[] = ['<article class="fv-doc">'];
  parts.push(
    `<header class="fv-feature fv-block" tabindex="0" data-line="${feature.location.line}">` +
      renderTags(feature.tags) +
      `<div class="fv-eyebrow">${escapeHtml(feature.keyword)}</div>` +
      `<h1>${escapeHtml(feature.name)}</h1>` +
      renderDescription(feature.description, 'fv-lead') +
      '</header>'
  );
  for (const child of feature.children) {
    if (child.background) {
      parts.push(renderBackground(child.background));
    } else if (child.scenario) {
      parts.push(renderScenario(child.scenario, context));
    } else if (child.rule) {
      parts.push(renderRule(child.rule, context));
    }
  }
  parts.push('</article>');
  return parts.join('\n');
}

function renderRule(rule: Rule, context: RenderContext): string {
  const children = rule.children
    .map((child) => {
      if (child.background) {
        return renderBackground(child.background);
      }
      return child.scenario ? renderScenario(child.scenario, context) : '';
    })
    .join('\n');
  return (
    '<section class="fv-rule">' +
    `<div class="fv-rule-header fv-block" tabindex="0" data-line="${rule.location.line}">` +
    renderTags(rule.tags) +
    `<div class="fv-eyebrow">${escapeHtml(rule.keyword)}</div>` +
    `<h2>${escapeHtml(rule.name)}</h2>` +
    renderDescription(rule.description) +
    '</div>' +
    children +
    '</section>'
  );
}

function renderBackground(background: Background): string {
  return (
    `<section class="fv-card fv-background fv-block" tabindex="0" data-line="${background.location.line}">` +
    cardHeader(background.keyword, [], escapeHtml(background.name), '') +
    renderDescription(background.description) +
    renderSteps(background.steps) +
    '</section>'
  );
}

function renderScenario(scenario: Scenario, context: RenderContext): string {
  if (isOutline(scenario, context.language)) {
    return renderOutline(scenario, context);
  }
  return (
    `<section class="fv-card fv-scenario fv-block" tabindex="0" data-line="${scenario.location.line}">` +
    cardHeader(scenario.keyword, scenario.tags, escapeHtml(scenario.name), '') +
    renderDescription(scenario.description) +
    renderSteps(scenario.steps) +
    '</section>'
  );
}

function renderOutline(scenario: Scenario, context: RenderContext): string {
  const rowCount = scenario.examples.reduce((count, examples) => count + (examples.tableHeader ? examples.tableBody.length : 0), 0);
  const meta = `<span class="fv-muted">${rowCount} ${rowCount === 1 ? 'example' : 'examples'}</span>`;
  const header =
    cardHeader(scenario.keyword, scenario.tags, placeholders(scenario.name), meta) + renderDescription(scenario.description);
  const template =
    renderSteps(scenario.steps, true) +
    (scenario.examples.length > 0 ? scenario.examples.map(renderExamplesTable).join('') : '<p class="fv-muted">No example rows.</p>');

  if (rowCount === 0) {
    return `<section class="fv-card fv-outline fv-block" tabindex="0" data-line="${scenario.location.line}">${header}${template}</section>`;
  }

  const id = `outline-${scenario.location.line}`;
  return (
    `<section class="fv-card fv-outline" data-line="${scenario.location.line}">` +
    `<div class="fv-block" tabindex="0" data-line="${scenario.location.line}">${header}</div>` +
    `<div class="fv-tabs" data-tabs="${id}">` +
    '<div class="fv-tabs-list" role="tablist" aria-label="Outline view">' +
    `<button type="button" class="fv-tab" role="tab" id="${id}-examples-tab" aria-controls="${id}-examples" aria-selected="true" data-tab="examples">Examples</button>` +
    `<button type="button" class="fv-tab" role="tab" id="${id}-template-tab" aria-controls="${id}-template" aria-selected="false" tabindex="-1" data-tab="template">Template</button>` +
    '</div>' +
    `<div class="fv-tab-panel" role="tabpanel" id="${id}-examples" aria-labelledby="${id}-examples-tab" data-panel="examples">` +
    scenario.examples.map((examples) => renderExampleRows(scenario, examples, context)).join('') +
    '</div>' +
    `<div class="fv-tab-panel" role="tabpanel" id="${id}-template" aria-labelledby="${id}-template-tab" data-panel="template" hidden>` +
    template +
    '</div>' +
    '</div>' +
    '</section>'
  );
}

/** Each example row as the scenario it stands for, with filled values marked. */
function renderExampleRows(scenario: Scenario, examples: Examples, context: RenderContext): string {
  const header = examples.tableHeader?.cells.map((cell) => cell.value) ?? [];
  if (!examples.tableHeader || examples.tableBody.length === 0) {
    return '';
  }
  const description = renderDescription(examples.description);
  const showGroup = scenario.examples.length > 1 || examples.name !== '' || examples.tags.length > 0 || description !== '';
  const group = showGroup
    ? `<div class="fv-examples-group" data-line="${examples.location.line}">` +
      `<span class="fv-eyebrow">${escapeHtml(examples.keyword)}</span>` +
      (examples.name ? ` <span class="fv-examples-name">${escapeHtml(examples.name)}</span>` : '') +
      renderTags(examples.tags) +
      description +
      '</div>'
    : '';

  const rows = examples.tableBody
    .map((row) => {
      const pickle = context.pickleByRow.get(row.id);
      if (!pickle) {
        return '';
      }
      const values = row.cells.map((cell) => cell.value);
      const stepsById = new Map(pickle.steps.map((step) => [step.astNodeIds[0], step]));
      const steps = scenario.steps
        .map((step) => {
          const filled = stepsById.get(step.id);
          return filled ? renderFilledStep(step, filled, header, values) : '';
        })
        .join('');
      return (
        `<div class="fv-example fv-block" tabindex="0" data-line="${row.location.line}">` +
        `<div class="fv-example-title">${filledText(scenario.name, header, values, pickle.name)}</div>` +
        `<ol class="fv-steps">${steps}</ol>` +
        '</div>'
      );
    })
    .join('');
  return `${group}<div class="fv-examples">${rows}</div>`;
}

function renderFilledStep(step: Step, filled: PickleStep, header: string[], values: string[]): string {
  let argument = '';
  const table = filled.argument?.dataTable;
  const doc = filled.argument?.docString;
  if (table && step.dataTable) {
    const rows = table.rows
      .map((row, rowIndex) => {
        const cells = row.cells
          .map((cell, cellIndex) => {
            const source = step.dataTable?.rows[rowIndex]?.cells[cellIndex]?.value ?? cell.value;
            return `<td>${filledText(source, header, values, cell.value)}</td>`;
          })
          .join('');
        return `<tr>${cells}</tr>`;
      })
      .join('');
    argument = `<div class="fv-table-wrap"><table class="fv-table">${rows}</table></div>`;
  } else if (doc && step.docString) {
    argument = renderDocString(doc.mediaType, filledText(step.docString.content, header, values, doc.content));
  }
  return (
    `<li class="fv-step" data-line="${step.location.line}">` +
    `<span class="fv-step-keyword">${escapeHtml(step.keyword.trim())}</span>` +
    `<span class="fv-step-text">${filledText(step.text, header, values, filled.text)}${argument}</span>` +
    '</li>'
  );
}

/** The compiler's text, with values marked when the split can be verified. */
function filledText(template: string, header: string[], values: string[], expected: string): string {
  const segments = fillSegments(template, header, values, expected);
  if (!segments) {
    return escapeHtml(expected);
  }
  return segments
    .map((segment) => (segment.filled ? `<mark class="fv-value">${escapeHtml(segment.text)}</mark>` : escapeHtml(segment.text)))
    .join('');
}

function cardHeader(keyword: string, tags: readonly Tag[], titleHtml: string, metaHtml: string): string {
  return (
    '<div class="fv-card-header">' +
    `<div class="fv-card-meta"><span class="fv-badge fv-badge-outline">${escapeHtml(keyword)}</span>${renderTagBadges(tags)}${metaHtml}</div>` +
    (titleHtml ? `<h3 class="fv-card-title">${titleHtml}</h3>` : '') +
    '</div>'
  );
}

function renderSteps(steps: readonly Step[], outline = false): string {
  if (steps.length === 0) {
    return '<p class="fv-muted">No steps.</p>';
  }
  const text = (value: string) => (outline ? placeholders(value) : escapeHtml(value));
  const items = steps.map((step) => {
    let argument = '';
    if (step.dataTable) {
      argument = renderTable(step.dataTable.rows, false, text);
    } else if (step.docString) {
      argument = renderDocString(step.docString.mediaType, text(step.docString.content));
    }
    return (
      `<li class="fv-step" data-line="${step.location.line}">` +
      `<span class="fv-step-keyword">${escapeHtml(step.keyword.trim())}</span>` +
      `<span class="fv-step-text">${text(step.text)}${argument}</span>` +
      '</li>'
    );
  });
  return `<ol class="fv-steps">${items.join('')}</ol>`;
}

function renderDocString(mediaType: string | undefined, contentHtml: string): string {
  const label = mediaType ? `<span class="fv-docstring-type">${escapeHtml(mediaType)}</span>` : '';
  return `<div class="fv-docstring">${label}<pre>${contentHtml}</pre></div>`;
}

function renderExamplesTable(examples: Examples): string {
  const rows = examples.tableHeader ? [examples.tableHeader, ...examples.tableBody] : [...examples.tableBody];
  const table = rows.length > 0 ? renderTable(rows, Boolean(examples.tableHeader), escapeHtml) : '<p class="fv-muted">No example rows.</p>';
  return (
    `<div class="fv-examples-group" data-line="${examples.location.line}">` +
    `<span class="fv-eyebrow">${escapeHtml(examples.keyword)}</span>` +
    (examples.name ? ` <span class="fv-examples-name">${escapeHtml(examples.name)}</span>` : '') +
    renderTags(examples.tags) +
    renderDescription(examples.description) +
    '</div>' +
    table
  );
}

function renderTable(rows: readonly TableRow[], firstRowIsHeader: boolean, text: (value: string) => string): string {
  const body = rows
    .map((row, index) => {
      const cellTag = firstRowIsHeader && index === 0 ? 'th' : 'td';
      const cells = row.cells.map((cell) => `<${cellTag}>${text(cell.value)}</${cellTag}>`).join('');
      return `<tr data-line="${row.location.line}">${cells}</tr>`;
    })
    .join('');
  return `<div class="fv-table-wrap"><table class="fv-table">${body}</table></div>`;
}

function renderTags(tags: readonly Tag[]): string {
  return tags.length > 0 ? `<div class="fv-tags">${renderTagBadges(tags)}</div>` : '';
}

function renderTagBadges(tags: readonly Tag[]): string {
  return tags.map((tag) => `<span class="fv-badge fv-badge-secondary">${escapeHtml(tag.name)}</span>`).join('');
}

function renderDescription(description: string, className = 'fv-description'): string {
  const text = description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .join('\n')
    .trim();
  return text ? `<p class="${className}">${escapeHtml(text)}</p>` : '';
}

/** Escape, then mark `<placeholders>` in outline text. */
function placeholders(text: string): string {
  return escapeHtml(text).replace(/&lt;(.+?)&gt;/g, '<span class="fv-placeholder">&lt;$1&gt;</span>');
}

function renderErrors(parsed: ParsedFeature): string {
  const items = parsed.errors
    .map((error) => {
      const line = error.location?.line;
      const where = line ? `<span class="fv-error-line">Line ${line}</span> ` : '';
      return `<li${line ? ` class="fv-block" tabindex="0" data-line="${line}"` : ''}>${where}${escapeHtml(error.message)}</li>`;
    })
    .join('');
  const errorLines = new Set(parsed.errors.map((error) => error.location?.line).filter((line): line is number => !!line));
  const source = parsed.source
    .split(/\r?\n/)
    .map((text, index) => {
      const line = index + 1;
      const cls = errorLines.has(line) ? ' class="fv-source-error"' : '';
      return `<span${cls} data-line="${line}"><span class="fv-line-number">${line}</span>${escapeHtml(text)}</span>`;
    })
    .join('\n');
  return (
    '<div class="fv-alert fv-alert-destructive" role="alert">' +
    '<div class="fv-alert-title">This file could not be parsed</div>' +
    `<ul class="fv-alert-description">${items}</ul>` +
    '</div>' +
    `<pre class="fv-source">${source}</pre>`
  );
}
