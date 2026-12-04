import { describe, expect, it } from 'vitest';
import { parseFeature } from '../src/core/gherkin';
import { buildPaths } from '../src/core/paths';

const URI = 'file:///ws/a.feature';

function paths(source: string) {
  const parsed = parseFeature(source, URI);
  expect(parsed.errors).toEqual([]);
  return buildPaths(parsed);
}

describe('parseFeature', () => {
  it('reports malformed input with its line and no document', () => {
    const parsed = parseFeature('pFeature: Broken\n  Scenario: x\n    Given y\n', URI);
    expect(parsed.document).toBeUndefined();
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.errors[0].location).toEqual({ uri: URI, line: 1 });
    expect(buildPaths(parsed)).toEqual([]);
  });

  it('accepts a file with no feature', () => {
    const parsed = parseFeature('# only a comment\n', URI);
    expect(parsed.errors).toEqual([]);
    expect(buildPaths(parsed)).toEqual([]);
  });
});

describe('buildPaths', () => {
  it('puts feature and rule backgrounds first, in order, with source lines', () => {
    const result = paths(`Feature: F
  Background:
    Given feature setup
  Rule: R
    Background:
      Given rule setup
    Scenario: S
      When act
      Then outcome
`);
    expect(result).toHaveLength(1);
    const [path] = result;
    expect(path.kind).toBe('scenario');
    expect(path.ruleName).toBe('R');
    expect(path.location).toEqual({ uri: URI, line: 7 });
    expect(path.steps.map((step) => [step.type, step.text, step.location.line])).toEqual([
      ['Context', 'feature setup', 3],
      ['Context', 'rule setup', 6],
      ['Action', 'act', 8],
      ['Outcome', 'outcome', 9],
    ]);
  });

  it('resolves And/But/* to the preceding type, across the background boundary', () => {
    const [path] = paths(`Feature: F
  Background:
    Given a
  Scenario: S
    And b
    When c
    But d
    * e
`);
    expect(path.steps.map((step) => step.type)).toEqual(['Context', 'Context', 'Action', 'Action', 'Action']);
  });

  it('gives a step with no earlier typed step the Unknown type', () => {
    const [path] = paths(`Feature: F
  Scenario: S
    * a
    And b
`);
    expect(path.steps.map((step) => step.type)).toEqual(['Unknown', 'Unknown']);
  });

  it('keeps data tables and doc strings as step arguments', () => {
    const [path] = paths(`Feature: F
  Scenario: S
    Given users:
      | name | role  |
      | Ann  | admin |
    When the body is
      """json
      {"a": 1}
      """
`);
    expect(path.steps[0].argument).toEqual({ kind: 'dataTable', rows: [['name', 'role'], ['Ann', 'admin']] });
    expect(path.steps[1].argument).toEqual({ kind: 'docString', content: '{"a": 1}', mediaType: 'json' });
  });

  it('inherits feature, rule and scenario tags', () => {
    const [path] = paths(`@f
Feature: F
  @r
  Rule: R
    @s
    Scenario: S
      Given a
`);
    expect(path.tags).toEqual(['@f', '@r', '@s']);
  });

  it('makes an outline template with unfilled placeholders, plus one path per example row', () => {
    const result = paths(`Feature: F
  Background:
    Given logged in
  Scenario Outline: Buy <item>
    When I buy <count> <item>
    Then I pay
    @cheap
    Examples: Cheap
      | item | count |
      | pen  | 2     |
    Examples: Dear
      | item | count |
      | car  | 1     |
`);
    const template = result.find((path) => path.kind === 'template')!;
    expect(template.id).toBe(`${URI}#L4:template`);
    expect(template.templateId).toBe(template.id);
    expect(template.name).toBe('Buy <item>');
    expect(template.steps.map((step) => [step.text, step.template])).toEqual([
      ['logged in', false],
      ['I buy <count> <item>', true],
      ['I pay', false],
    ]);

    const rows = result.filter((path) => path.kind === 'exampleRow');
    expect(rows.map((row) => [row.id, row.name, row.templateId, row.tags])).toEqual([
      [`${URI}#L10`, 'Buy pen', template.id, ['@cheap']],
      [`${URI}#L13`, 'Buy car', template.id, []],
    ]);
    expect(rows[0].steps[1]).toMatchObject({ text: 'I buy 2 pen', template: false, location: { line: 5 } });
    expect(rows[0].exampleRow).toEqual({
      examplesName: 'Cheap',
      header: ['item', 'count'],
      values: ['pen', '2'],
      location: { uri: URI, line: 10 },
    });
  });

  it('still makes a template path for an outline with no example rows', () => {
    const result = paths(`Feature: F
  Scenario Outline: O
    Given a <thing>
`);
    expect(result.map((path) => path.kind)).toEqual(['template']);
    expect(result[0].steps[0]).toMatchObject({ text: 'a <thing>', template: true });
  });

  it('marks template placeholders inside step arguments', () => {
    const [template] = paths(`Feature: F
  Scenario Outline: O
    Given rows:
      | <name> |
    Examples:
      | name |
      | x    |
`).filter((path) => path.kind === 'template');
    expect(template.steps[0]).toMatchObject({ template: true, argument: { kind: 'dataTable', rows: [['<name>']] } });
  });

  it('gives a scenario with no steps an empty path and no background', () => {
    const [path] = paths(`Feature: F
  Background:
    Given a
  Scenario: Empty
`);
    expect(path.steps).toEqual([]);
  });
});

describe('asterisk steps', () => {
  it('lets an And after a * keep the type the * took', () => {
    const parsed = parseFeature('Feature: F\n  Scenario: S\n    Given a\n    * b\n    And c\n    When d\n', 'file:///ws/a.feature');
    expect(buildPaths(parsed)[0].steps.map((step) => step.type)).toEqual(['Context', 'Context', 'Context', 'Action']);
  });
});
