# Paths come from the official Gherkin pickle compiler

Graph paths are built from the pickles produced by `@cucumber/gherkin`'s `compile`, not by walking the AST ourselves. Pickles already apply Cucumber's own rules for background order, rule backgrounds, And/But type resolution (including across the background boundary), tag inheritance and outline substitution. Re-implementing these rules would risk paths that differ from what Cucumber runs. The AST is still used to render the preview and to link pickle steps back to source lines.

Outline template paths are made with the same compiler: each outline is compiled once more with a synthetic example row whose header matches no placeholder, so every `<placeholder>` stays unfilled. Outlines with no example rows still get a template path this way.

## Consequences

- One rule differs from the compiler: Gherkin types a `*` step as Unknown (and an And after it too), but the approved definition of **Effective step type** says `*` takes the preceding type (confirmed by the owner on 2026-12-04: `* x` after a Given is the same step as `Given x`). The adapter applies that rule on top of the pickle types; every other type comes from the compiler.
- The compiler runs an outline with no Examples as a plain scenario. The adapter drops that pickle, because the template path already stands for the outline.

## Considered Options

- **Walk the AST and assemble paths ourselves.** This would make templates easy, but it would duplicate the compiler's rules and drift from them when Gherkin changes.
