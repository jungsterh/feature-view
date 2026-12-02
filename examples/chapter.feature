Feature: Chapter management
  Background:
    Given the user is authenticated
    And a workspace exists

  Scenario: Create a chapter
    When the user creates a chapter named "Kafka"
    Then the chapter appears in the workspace

  Scenario: Reject an empty name
    When the user creates a chapter with an empty name
    Then the request is rejected

  Scenario: Delete a chapter
    Given a chapter exists
    When the user confirms chapter deletion
    Then the chapter is removed
