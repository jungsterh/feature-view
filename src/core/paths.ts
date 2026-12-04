// Turn parsed features into Paths (see GLOSSARY.md). Pure.

import type { Examples, GherkinDocument, PickleStep, Scenario, TableRow } from '@cucumber/messages';
import { isOutline, type ParsedFeature } from './gherkin';
import type { PathStep, SpecPath, StepArgument, StepType } from './model';

interface AstIndex {
  stepLines: Map<string, number>;
  /** Keyword type as the parser classified it (Conjunction for And/But, Unknown for `*`). */
  stepKeywordTypes: Map<string, string>;
  scenarioStepIds: Set<string>;
  scenarios: Map<string, { scenario: Scenario; ruleName?: string }>;
  rows: Map<string, { examples: Examples; row: TableRow }>;
}

const PLACEHOLDER = /<[^<>]+>/;

export function buildPaths(parsed: ParsedFeature): SpecPath[] {
  const document = parsed.document;
  if (!document?.feature) {
    return [];
  }
  const index = indexDocument(document);
  const featureName = document.feature.name;
  const language = document.feature.language;
  const paths: SpecPath[] = [];

  for (const pickle of parsed.templatePickles) {
    const scenarioId = pickle.astNodeIds[0];
    const entry = index.scenarios.get(scenarioId);
    if (!entry) {
      continue;
    }
    const line = entry.scenario.location.line;
    paths.push({
      id: templatePathId(parsed.uri, line),
      kind: 'template',
      uri: parsed.uri,
      featureName,
      ruleName: entry.ruleName,
      name: entry.scenario.name,
      location: { uri: parsed.uri, line },
      tags: pickle.tags.map((tag) => tag.name),
      steps: toPathSteps(pickle.steps, parsed.uri, index, true),
    });
  }

  for (const pickle of parsed.pickles) {
    const entry = index.scenarios.get(pickle.astNodeIds[0]);
    if (!entry) {
      continue;
    }
    const rowId = pickle.astNodeIds[1];
    if (rowId === undefined && isOutline(entry.scenario, language)) {
      // The compiler runs an outline with no Examples as a plain scenario; its
      // template path already represents it.
      continue;
    }
    const scenarioLine = entry.scenario.location.line;
    const base = {
      uri: parsed.uri,
      featureName,
      ruleName: entry.ruleName,
      name: pickle.name,
      tags: pickle.tags.map((tag) => tag.name),
      steps: toPathSteps(pickle.steps, parsed.uri, index, false),
    };
    if (rowId === undefined) {
      paths.push({ ...base, id: `${parsed.uri}#L${scenarioLine}`, kind: 'scenario', location: { uri: parsed.uri, line: scenarioLine } });
      continue;
    }
    const row = index.rows.get(rowId);
    if (!row) {
      continue;
    }
    const rowLine = row.row.location.line;
    paths.push({
      ...base,
      id: `${parsed.uri}#L${rowLine}`,
      kind: 'exampleRow',
      location: { uri: parsed.uri, line: rowLine },
      templateId: templatePathId(parsed.uri, scenarioLine),
      exampleRow: {
        examplesName: row.examples.name,
        header: row.examples.tableHeader?.cells.map((cell) => cell.value) ?? [],
        values: row.row.cells.map((cell) => cell.value),
        location: { uri: parsed.uri, line: rowLine },
      },
    });
  }

  // Template paths carry the id their example rows point to.
  for (const path of paths) {
    if (path.kind === 'template') {
      path.templateId = path.id;
    }
  }
  return paths;
}

export function templatePathId(uri: string, outlineLine: number): string {
  return `${uri}#L${outlineLine}:template`;
}

function toPathSteps(steps: readonly PickleStep[], uri: string, index: AstIndex, fromTemplate: boolean): PathStep[] {
  let previous: StepType = 'Unknown';
  return steps.map((step) => {
    const pathStep = toPathStep(step, uri, index, fromTemplate, previous);
    previous = pathStep.type;
    return pathStep;
  });
}

function toPathStep(step: PickleStep, uri: string, index: AstIndex, fromTemplate: boolean, previous: StepType): PathStep {
  const astId = step.astNodeIds[0];
  const argument = toArgument(step);
  return {
    type: effectiveType(step, index.stepKeywordTypes.get(astId), previous),
    text: step.text,
    argument,
    template: fromTemplate && index.scenarioStepIds.has(astId) && hasPlaceholder(step.text, argument),
    fromBackground: !index.scenarioStepIds.has(astId),
    location: { uri, line: index.stepLines.get(astId) ?? 0 },
  };
}

/**
 * The compiler's type, except that `*` (which Gherkin classifies as Unknown)
 * takes the preceding step's type, like And and But. The compiler would also
 * leave an And after a `*` as Unknown; that is corrected the same way.
 * See docs/adr/0001-paths-from-gherkin-pickles.md.
 */
function effectiveType(step: PickleStep, keywordType: string | undefined, previous: StepType): StepType {
  if (keywordType === 'Unknown' || keywordType === 'Conjunction') {
    return previous;
  }
  return (step.type ?? 'Unknown') as StepType;
}

function toArgument(step: PickleStep): StepArgument | undefined {
  const table = step.argument?.dataTable;
  if (table) {
    return { kind: 'dataTable', rows: table.rows.map((row) => row.cells.map((cell) => cell.value)) };
  }
  const doc = step.argument?.docString;
  if (doc) {
    return doc.mediaType
      ? { kind: 'docString', content: doc.content, mediaType: doc.mediaType }
      : { kind: 'docString', content: doc.content };
  }
  return undefined;
}

function hasPlaceholder(text: string, argument: StepArgument | undefined): boolean {
  if (PLACEHOLDER.test(text)) {
    return true;
  }
  if (argument?.kind === 'dataTable') {
    return argument.rows.some((row) => row.some((cell) => PLACEHOLDER.test(cell)));
  }
  if (argument?.kind === 'docString') {
    return PLACEHOLDER.test(argument.content) || PLACEHOLDER.test(argument.mediaType ?? '');
  }
  return false;
}

function indexDocument(document: GherkinDocument): AstIndex {
  const index: AstIndex = {
    stepLines: new Map(),
    stepKeywordTypes: new Map(),
    scenarioStepIds: new Set(),
    scenarios: new Map(),
    rows: new Map(),
  };
  const addSteps = (steps: Scenario['steps']) => {
    for (const step of steps) {
      index.stepLines.set(step.id, step.location.line);
      index.stepKeywordTypes.set(step.id, step.keywordType ?? 'Unknown');
    }
  };
  const addScenario = (scenario: Scenario, ruleName?: string) => {
    index.scenarios.set(scenario.id, { scenario, ruleName });
    addSteps(scenario.steps);
    for (const step of scenario.steps) {
      index.scenarioStepIds.add(step.id);
    }
    for (const examples of scenario.examples) {
      for (const row of examples.tableBody) {
        index.rows.set(row.id, { examples, row });
      }
    }
  };
  for (const child of document.feature?.children ?? []) {
    if (child.background) {
      addSteps(child.background.steps);
    }
    if (child.scenario) {
      addScenario(child.scenario);
    }
    if (child.rule) {
      for (const ruleChild of child.rule.children) {
        if (ruleChild.background) {
          addSteps(ruleChild.background.steps);
        }
        if (ruleChild.scenario) {
          addScenario(ruleChild.scenario, child.rule.name);
        }
      }
    }
  }
  return index;
}

