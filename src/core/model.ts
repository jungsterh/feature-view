// Internal model of specified behavior. Pure data: no VS Code, no DOM.

export type StepType = 'Context' | 'Action' | 'Outcome' | 'Unknown';

export interface SourceLocation {
  /** Document URI as a string (file:///...). */
  uri: string;
  /** 1-based line. */
  line: number;
}

export type StepArgument =
  | { kind: 'dataTable'; rows: string[][] }
  | { kind: 'docString'; content: string; mediaType?: string };

export interface PathStep {
  type: StepType;
  text: string;
  argument?: StepArgument;
  /** True for an outline step that still holds unfilled `<placeholders>`. */
  template: boolean;
  /** True for a step that comes from a feature or rule background. */
  fromBackground: boolean;
  location: SourceLocation;
}

export type PathKind = 'scenario' | 'template' | 'exampleRow';

export interface ExampleRowInfo {
  examplesName: string;
  header: string[];
  values: string[];
  location: SourceLocation;
}

export interface SpecPath {
  /** Stable across refreshes: derived from URI and source line. */
  id: string;
  kind: PathKind;
  uri: string;
  featureName: string;
  ruleName?: string;
  /** Scenario name; for an example row, the name with placeholders filled. */
  name: string;
  /** Line of the scenario, or of the example row. */
  location: SourceLocation;
  tags: string[];
  steps: PathStep[];
  /** For template and exampleRow paths: id of the outline's template path. */
  templateId?: string;
  exampleRow?: ExampleRowInfo;
}

export interface ParseIssue {
  message: string;
  location?: SourceLocation;
}

export const stepTypeLabel: Record<StepType, string> = {
  Context: 'Given',
  Action: 'When',
  Outcome: 'Then',
  Unknown: '*',
};
