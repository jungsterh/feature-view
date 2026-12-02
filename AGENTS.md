# Agent instructions

- Read REQUIREMENTS.md and PROGRESS.md before changes; load only relevant source and tests.
- Keep FeatureView a read-only viewer and graph explorer. Do not add editing, test management, cloud services or AI features without approval.
- Use the official Cucumber Gherkin parser; do not implement Gherkin parsing with ad hoc regex.
- Keep parsing, graph construction, VS Code integration and presentation separate. Prefer small pure functions, explicit interfaces and dependency injection where useful.
- Preserve source locations, scenario identity and step arguments. Never fabricate graph paths or infer that matched step definitions pass tests.
- Use safe rendering: escape untrusted source text; apply restrictive webview CSP; validate messages and workspace paths.
- Add focused unit/integration tests for behavior changes. Run compile and relevant tests before claiming verification.
- Update PROGRESS.md with current state, evidence, blockers and next action. Do not duplicate requirements or keep session logs.
- Do not weaken tests or change approved behavior to make implementation pass.
