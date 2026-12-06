// Behavioral tests: the scenarios in features/ run against FeatureView's pure core.
export default {
  paths: ['features/**/*.feature'],
  requireModule: ['tsx/cjs'],
  require: ['features/support/**/*.ts', 'features/step_definitions/**/*.ts'],
  format: ['progress'],
  strict: true,
};
