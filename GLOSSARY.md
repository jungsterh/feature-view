# FeatureView

FeatureView reads Gherkin specifications and shows the behavior they specify, both one file at a time and as one aggregated graph. It never changes the specifications.

## Specification

**Effective step type**:
A step is Given, When or Then. An And, But or `*` step takes the type of the step before it, so `* the basket has a pen` after a Given is the same step as `Given the basket has a pen`. An And, But or `*` step with no earlier typed step has the type **Unknown**.
_Avoid_: keyword, step kind

**Step identity**:
What makes two steps the same step: the **Effective step type**, the exact step text, and the step's argument (every data table cell in order, or doc string content with its media type). The keyword word itself is not part of it.
_Avoid_: step label, step name

**Example row**:
One body row of an outline's Examples table, which turns the outline into one **Concrete path**.
_Avoid_: example, variant, combination

## Graph

**Path**:
The ordered steps of one scenario or one **Example row**, with the applicable feature and rule backgrounds first.
_Avoid_: flow, journey, permutation

**Concrete path**:
A **Path** whose steps contain no unfilled outline placeholders.

**Outline template path**:
The **Path** of a scenario outline as written, with `<placeholders>` left unfilled. It stands for the outline's **Example rows** and implies no other combination.
_Avoid_: abstract path, generic path

**Behavior graph**:
A trie of the **Paths** in one **Scope**. It shows specified behavior only, never every possible ordering of steps and never what runs at runtime.
_Avoid_: flow chart, state machine, call graph

**Node**:
One step at one prefix position in the **Behavior graph**. Two **Paths** share a node only when every step up to and including it has the same **Step identity**.
_Avoid_: state, vertex

**Path end**:
The record on a **Node** of each **Path** whose last step is that node. A node can be a path end and also continue into other paths.
_Avoid_: leaf, terminal state

**Path count**:
How many **Paths** pass through a **Node** or edge.
_Avoid_: occurrence count, hits

**Source location**:
A file and line where a step of a **Node** is written. A step in a background has one source location however many **Paths** it appears in.

**Scope**:
The set of feature files that feed one **Behavior graph**: the current file, its folder with all subfolders, or the workspace root that contains it.
_Avoid_: project, selection
