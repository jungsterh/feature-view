@preview
Feature: Feature preview
  FeatureView shows a .feature file as a read-only page. Every piece of
  source text is shown as text, never as markup, and the source file is
  never changed.

  Scenario: Features, rules, backgrounds, tables and doc strings are shown
    Given the feature file "shop.feature":
      ```
      @shop
      Feature: Shop
        Customers buy things.

        Background:
          Given a shop

        Rule: Buying
          Scenario: Browse
            Given a catalogue:
              | item |
              | pen  |
            Then I get a receipt
              """text
              receipt no. 1
              """
      ```
    When I open the preview of "shop.feature"
    Then the preview shows "Shop"
    And the preview shows "Customers buy things."
    And the preview shows "@shop"
    And the preview shows "Buying"
    And the preview shows "a shop"
    And the preview shows "pen"
    And the preview shows "receipt no. 1"

  Scenario: Source text that looks like markup stays text
    Given the feature file "markup.feature":
      ```
      Feature: <img src=x onerror=alert(1)>
        Background: <strong>Setup</strong>
          Given ready
        Scenario: "q" & 's'
          Given <script>x</script>
      ```
    When I open the preview of "markup.feature"
    Then the preview contains no "img" element
    And the preview contains no "strong" element
    And the preview contains no "script" element
    And the preview shows "<strong>Setup</strong>"
    And the preview shows "\"q\" & 's'"

  Scenario: Each example row is shown as the scenario it stands for
    Given the feature file "buy.feature":
      ```
      Feature: Buy
        Scenario Outline: Buy <item>
          When I buy <count> <item>
          Then I pay <price>
          Examples:
            | item | count | price |
            | pen  | 2     | 1.00  |
            | ink  | 1     | 3.50  |
      ```
    When I open the preview of "buy.feature"
    Then the Examples tab shows 2 scenarios
    And the Examples tab shows "I buy 2 pen"
    And the Examples tab shows "I pay 3.50"
    And the Template tab shows "I buy <count> <item>"

  Scenario: The description of a single, unnamed Examples group is kept
    Given the feature file "account.feature":
      ```
      Feature: Account
        Scenario Outline: Use an account
          Given account <value>
          Examples:
            Use only approved account numbers.
            | value |
            | 123   |
      ```
    When I open the preview of "account.feature"
    Then the Examples tab shows "Use only approved account numbers."
    And the Template tab shows "Use only approved account numbers."

  Scenario: A file that cannot be parsed shows the error and keeps the source
    Given the feature file "broken.feature":
      ```
      Feature: Broken
        Scenario: S
          Given ok
        Nonsense line
      ```
    When I open the preview of "broken.feature"
    Then the preview reports a parse error on line 4
    And the preview shows "Nonsense line"
