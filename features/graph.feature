@graph
Feature: Behavior graph
  The behavior graph shows the scenario paths that feature files specify.
  Paths that start with the same steps share those steps; paths are never
  joined anywhere else. The graph shows specified paths only: it never
  claims that a path runs or passes.

  Background:
    Given the feature file "account.feature":
      ```
      @account
      Feature: Account
        Background:
          Given the user is signed in

        Scenario: Change the name
          When the user changes the name
          Then the name is saved

        @slow
        Scenario: Close the account
          When the user closes the account
          Then the account is closed
      ```

  Scenario: Paths share identical first steps and branch where they differ
    When I open the behavior graph
    Then the graph has 1 node for "the user is signed in"
    And the step "the user is signed in" is on 2 paths
    And the steps after "the user is signed in" are:
      | the user changes the name   |
      | the user closes the account |

  Scenario: Equal steps in different files merge only when their prefix is equal
    Given the feature file "profile.feature":
      ```
      Feature: Profile
        Scenario: Change the name from the profile
          Given the user is signed in
          When the user changes the name
          Then the profile shows the new name

        Scenario: Saved without signing in
          Given a guest
          Then the name is saved
      ```
    When I open the behavior graph
    Then the step "the user is signed in" is on 3 paths
    And the step "the user is signed in" is written in 2 places
    And the graph has 2 nodes for "the name is saved"

  Scenario: A step of unknown type never matches a Given step
    Given the feature file "types.feature":
      ```
      Feature: Types
        Scenario: Typed
          Given ready
        Scenario: Untyped
          * ready
      ```
    When I open the behavior graph
    Then the graph has 2 nodes for "ready"

  Scenario: A path that ends inside a longer path stays visible
    Given the feature file "short.feature":
      ```
      Feature: Short
        Scenario: Only signed in
          Given the user is signed in
      ```
    When I open the behavior graph
    Then the scenario "Only signed in" ends at "the user is signed in"

  Scenario: An outline is one template path that lists its example rows
    Given the feature file "buy.feature":
      ```
      Feature: Buy
        Scenario Outline: Buy
          Given a shop
          When I buy <item>
          Then I pay
          Examples:
            | item |
            | pen  |
            | car  |
      ```
    When I open the behavior graph
    Then the step "I buy <item>" is marked as an outline template
    And the graph has 0 nodes for "I buy pen"
    And the outline "Buy" lists the example rows:
      | pen |
      | car |

  Scenario: An expanded example row becomes its own path
    Given the feature file "buy.feature":
      ```
      Feature: Buy
        Scenario Outline: Buy
          Given a shop
          When I buy <item>
          Examples:
            | item |
            | pen  |
            | car  |
      ```
    When I open the behavior graph with the example row on line 7 of "buy.feature" expanded
    Then the graph has 1 node for "I buy pen"
    And the graph has 0 nodes for "I buy car"

  Scenario: An outline step and a literal step with equal text share a node
    Given the feature file "values.feature":
      ```
      Feature: Values
        Scenario Outline: Parameterized
          Given value <value>
          Then outline result
          Examples:
            | value |
            | 123   |
        Scenario: Literal
          Given value <value>
          Then literal result
      ```
    When I open the behavior graph
    Then the graph has 1 node for "value <value>"
    And the step "value <value>" is on 2 paths
    And the step "value <value>" is marked as an outline template

  Scenario: Example row details keep their filled-in data tables and doc strings
    Given the feature file "request.feature":
      ```
      Feature: Request
        Scenario Outline: Send
          Given a request
            | account | <value> |
          When the body is
            """json
            {"account":"<value>"}
            """
          Examples:
            | value |
            | 123   |
      ```
    When I open the behavior graph
    Then example row "123" of the outline "Send" has a data table with "account" and "123"
    And example row "123" of the outline "Send" has a "json" doc string '{"account":"123"}'

  Scenario: The tag filter keeps or drops whole paths, with inherited tags
    When I open the behavior graph filtered by "@account and not @slow"
    Then the graph contains the scenarios:
      | Change the name |

  Scenario: An invalid tag expression is reported
    When I open the behavior graph filtered by "@account and"
    Then the tag filter reports an error

  Scenario: A file that fails to parse is left out with a warning
    Given the feature file "broken.feature":
      ```
      Feature: Broken
        Scenario: S
          Given ok
        Nonsense line
      ```
    When I open the behavior graph
    Then "broken.feature" is skipped with a parse error on line 4
    And the graph contains the scenarios:
      | Change the name   |
      | Close the account |
