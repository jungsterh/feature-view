// Preview webview script. Receives escaped HTML from the extension host and
// handles navigation. Sends only validated message shapes back.

import type { HostToPreview, PreviewToHost } from '../shared/protocol';

declare function acquireVsCodeApi(): { postMessage(message: PreviewToHost): void };

const vscode = acquireVsCodeApi();
const root = document.getElementById('preview')!;
/** Selected tab per outline, kept across re-renders. */
const selectedTabs = new Map<string, string>();
let shownDocument: string | undefined;
/** True while focus is restored after a re-render, so it is not reported as a selection. */
let restoring = false;

/** Mark the steps or section at a line (selected in the graph) and scroll to them. */
function highlightLine(line: number): void {
  for (const old of root.querySelectorAll('.fv-linked')) old.classList.remove('fv-linked');
  const atLine = [...root.querySelectorAll<HTMLElement>(`[data-line="${line}"]`)].filter((element) => !element.closest('[hidden]'));
  for (const element of atLine) element.classList.add('fv-linked');
  atLine[0]?.scrollIntoView({ block: 'center' });
}

// Moving to a section (click or keyboard) highlights its path in the graph.
root.addEventListener('focusin', (event) => {
  if (restoring) return;
  const block = (event.target as Element).closest<HTMLElement>('.fv-block');
  const line = Number(block?.dataset.line);
  if (Number.isInteger(line) && line >= 1) vscode.postMessage({ type: 'select', line });
});

function selectTab(tabs: HTMLElement, name: string, focus = false): void {
  for (const tab of tabs.querySelectorAll<HTMLElement>('[role="tab"]')) {
    const selected = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focus) tab.focus();
  }
  for (const panel of tabs.querySelectorAll<HTMLElement>('[role="tabpanel"]')) {
    panel.hidden = panel.dataset.panel !== name;
  }
  if (tabs.dataset.tabs) selectedTabs.set(tabs.dataset.tabs, name);
}

root.addEventListener('click', (event) => {
  const tab = (event.target as Element).closest<HTMLElement>('[role="tab"]');
  const tabs = tab?.closest<HTMLElement>('.fv-tabs');
  if (tab?.dataset.tab && tabs) selectTab(tabs, tab.dataset.tab);
});

root.addEventListener('keydown', (event) => {
  const tab = (event.target as Element).closest<HTMLElement>('[role="tab"]');
  const tabs = tab?.closest<HTMLElement>('.fv-tabs');
  if (!tab || !tabs || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
  const all = [...tabs.querySelectorAll<HTMLElement>('[role="tab"]')];
  const next = all[(all.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
  if (next.dataset.tab) selectTab(tabs, next.dataset.tab, true);
  event.preventDefault();
  event.stopPropagation();
});

window.addEventListener('message', (event: MessageEvent<HostToPreview>) => {
  const message = event.data;
  if (message?.type === 'highlight' && typeof message.line === 'number') {
    highlightLine(message.line);
    return;
  }
  if (message?.type !== 'update' || typeof message.html !== 'string') {
    return;
  }
  // A dynamic preview that switched files starts at the top with default tabs.
  const sameDocument = message.document === shownDocument;
  shownDocument = message.document;
  if (!sameDocument) selectedTabs.clear();
  const focusedLine = sameDocument ? (document.activeElement as HTMLElement | null)?.dataset?.line : undefined;
  const scroll = sameDocument ? window.scrollY : 0;
  // The HTML is rendered by the extension host with every source string escaped.
  root.innerHTML = message.html;
  for (const tabs of root.querySelectorAll<HTMLElement>('.fv-tabs')) {
    const chosen = tabs.dataset.tabs ? selectedTabs.get(tabs.dataset.tabs) : undefined;
    if (chosen) selectTab(tabs, chosen);
  }
  window.scrollTo(0, scroll);
  if (focusedLine) {
    restoring = true;
    root.querySelector<HTMLElement>(`.fv-block[data-line="${CSS.escape(focusedLine)}"]`)?.focus({ preventScroll: true });
    restoring = false;
  }
  if (typeof message.highlightLine === 'number') highlightLine(message.highlightLine);
});

/** Navigable sections, skipping those inside a hidden tab. */
function blocks(): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('.fv-block')].filter((block) => !block.closest('[hidden]'));
}

function revealLine(element: Element | null): void {
  const target = element?.closest<HTMLElement>('[data-line]');
  const line = Number(target?.dataset.line);
  if (Number.isInteger(line) && line >= 1) {
    vscode.postMessage({ type: 'reveal', line });
  }
}

root.addEventListener('dblclick', (event) => {
  revealLine(event.target as Element);
});

document.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || (event.target as Element).closest?.('[role="tab"]') || event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  const all = blocks();
  const current = all.indexOf(document.activeElement as HTMLElement);
  const move = (delta: number) => {
    const next = all[Math.min(Math.max(current + delta, 0), all.length - 1)];
    if (next) {
      event.preventDefault();
      next.focus();
      next.scrollIntoView({ block: 'nearest' });
    }
  };
  switch (event.key) {
    case 'j':
    case 'ArrowDown':
      if (event.key === 'j' || current >= 0) {
        move(current < 0 ? 0 : 1);
      }
      break;
    case 'k':
    case 'ArrowUp':
      if (event.key === 'k' || current >= 0) {
        move(current < 0 ? 0 : -1);
      }
      break;
    case 'Home':
      if (current >= 0) {
        move(-all.length);
      }
      break;
    case 'End':
      if (current >= 0) {
        move(all.length);
      }
      break;
    case 'Enter':
      if (current >= 0) {
        event.preventDefault();
        revealLine(all[current]);
      }
      break;
  }
});

vscode.postMessage({ type: 'ready' });
