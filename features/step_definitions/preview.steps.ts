import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import { parseFeature } from '../../src/core/gherkin';
import { renderPreviewBody } from '../../src/core/previewHtml';
import type { FeatureViewWorld } from '../support/world';

Given('the feature file {string}:', function (this: FeatureViewWorld, name: string, source: string) {
  this.files.set(name, source);
});

When('I open the preview of {string}', function (this: FeatureViewWorld, name: string) {
  const source = this.files.get(name);
  assert.ok(source !== undefined, `no feature file named ${name}`);
  this.html = renderPreviewBody(parseFeature(source, this.uriOf(name)));
});

Then('the preview shows {string}', function (this: FeatureViewWorld, text: string) {
  assert.ok(visibleText(this.html).includes(text), `the preview does not show "${text}"`);
});

Then('the preview contains no {string} element', function (this: FeatureViewWorld, tag: string) {
  assert.ok(!new RegExp(`<${tag}[\\s>]`, 'i').test(this.html), `the preview contains a <${tag}> element`);
});

Then('the Examples tab shows {int} scenarios', function (this: FeatureViewWorld, count: number) {
  assert.equal(tabPanel(this.html, 'examples').match(/class="fv-example /g)?.length ?? 0, count);
});

Then('the Examples tab shows {string}', function (this: FeatureViewWorld, text: string) {
  assert.ok(visibleText(tabPanel(this.html, 'examples')).includes(text), `the Examples tab does not show "${text}"`);
});

Then('the Template tab shows {string}', function (this: FeatureViewWorld, text: string) {
  assert.ok(visibleText(tabPanel(this.html, 'template')).includes(text), `the Template tab does not show "${text}"`);
});

Then('the preview reports a parse error on line {int}', function (this: FeatureViewWorld, line: number) {
  assert.ok(this.html.includes('role="alert"'), 'the preview shows no parse error');
  assert.ok(this.html.includes(`<span class="fv-error-line">Line ${line}</span>`), `no parse error reported on line ${line}`);
});

/** The text a reader sees: the preview's own markup removed and entities decoded. */
function visibleText(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function tabPanel(html: string, panel: 'examples' | 'template'): string {
  const start = html.indexOf(`data-panel="${panel}"`);
  assert.ok(start >= 0, `the preview has no ${panel} tab`);
  const end = panel === 'examples' ? html.indexOf('data-panel="template"', start) : -1;
  return html.slice(start, end < 0 ? undefined : end);
}
