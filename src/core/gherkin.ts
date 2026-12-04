// Adapter over the official Cucumber Gherkin parser and pickle compiler.
// See docs/adr/0001-paths-from-gherkin-pickles.md.

import { compile, dialects, generateMessages } from '@cucumber/gherkin';
import {
  IdGenerator,
  SourceMediaType,
  type Examples,
  type GherkinDocument,
  type Pickle,
  type Scenario,
} from '@cucumber/messages';
import type { ParseIssue } from './model';

export interface ParsedFeature {
  uri: string;
  source: string;
  /** Absent when the file could not be parsed. */
  document?: GherkinDocument;
  /** Pickles for scenarios and example rows, as Cucumber would run them. */
  pickles: readonly Pickle[];
  /** One pickle per scenario outline, with every placeholder left unfilled. */
  templatePickles: readonly Pickle[];
  errors: ParseIssue[];
}

/** Id of the synthetic example row used to compile outline templates. */
export const TEMPLATE_ROW_ID = 'featureview:template-row';
/** A header that no `<placeholder>` can match, so nothing is substituted. */
const NO_MATCH_HEADER = '\u0000featureview\u0000';

export function parseFeature(source: string, uri: string): ParsedFeature {
  const newId = IdGenerator.incrementing();
  const envelopes = generateMessages(source, uri, SourceMediaType.TEXT_X_CUCUMBER_GHERKIN_PLAIN, {
    includeSource: false,
    includeGherkinDocument: true,
    includePickles: false,
    newId,
  });

  const errors: ParseIssue[] = [];
  let document: GherkinDocument | undefined;
  for (const envelope of envelopes) {
    if (envelope.parseError) {
      const line = envelope.parseError.source.location?.line;
      errors.push({
        message: envelope.parseError.message,
        location: line ? { uri, line } : undefined,
      });
    }
    if (envelope.gherkinDocument) {
      document = envelope.gherkinDocument;
    }
  }

  if (!document || errors.length > 0) {
    return { uri, source, document: errors.length > 0 ? undefined : document, pickles: [], templatePickles: [], errors };
  }

  const pickles = compile(document, uri, newId);
  const templatePickles = compile(withTemplateExamples(document), uri, newId).filter(
    (pickle) => pickle.astNodeIds[1] === TEMPLATE_ROW_ID
  );
  return { uri, source, document, pickles, templatePickles, errors };
}

/**
 * Copy of the document where every outline has exactly one example row that
 * fills no placeholder. Compiling it yields each outline's template path with
 * Cucumber's own rules for backgrounds and step types. AST ids are unchanged.
 */
function withTemplateExamples(document: GherkinDocument): GherkinDocument {
  const language = document.feature?.language ?? 'en';
  const toTemplate = (scenario: Scenario): Scenario => {
    if (!isOutline(scenario, language)) {
      return scenario;
    }
    const cell = { location: scenario.location, value: NO_MATCH_HEADER };
    const examples: Examples = {
      location: scenario.location,
      tags: [],
      keyword: 'Examples',
      name: '',
      description: '',
      tableHeader: { location: scenario.location, cells: [cell], id: `${TEMPLATE_ROW_ID}:header` },
      tableBody: [{ location: scenario.location, cells: [cell], id: TEMPLATE_ROW_ID }],
      id: `${TEMPLATE_ROW_ID}:examples`,
    };
    return { ...scenario, examples: [examples] };
  };

  const feature = document.feature;
  if (!feature) {
    return document;
  }
  return {
    ...document,
    feature: {
      ...feature,
      children: feature.children.map((child) => {
        if (child.scenario) {
          return { ...child, scenario: toTemplate(child.scenario) };
        }
        if (child.rule) {
          return {
            ...child,
            rule: {
              ...child.rule,
              children: child.rule.children.map((ruleChild) =>
                ruleChild.scenario ? { ...ruleChild, scenario: toTemplate(ruleChild.scenario) } : ruleChild
              ),
            },
          };
        }
        return child;
      }),
    },
  };
}

/** True for a scenario outline, including one written with no Examples. */
export function isOutline(scenario: Scenario, language: string): boolean {
  if (scenario.examples.length > 0) {
    return true;
  }
  const keywords = dialects[language]?.scenarioOutline ?? dialects.en.scenarioOutline;
  return keywords.includes(scenario.keyword);
}
