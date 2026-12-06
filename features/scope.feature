@scope
Feature: Graph scope
  The graph opens on the active file and can be widened to its folder or
  its workspace folder.

  Scenario: Folder scope includes subfolders
    Given the workspace folder "file:///ws"
    When the graph is anchored at "file:///ws/orders/a.feature"
    Then "file:///ws/orders/returns/b.feature" is in the folder scope
    And "file:///ws/billing/c.feature" is not in the folder scope
    And "file:///ws/billing/c.feature" is in the workspace scope

  Scenario: Workspace scope is the innermost workspace folder that contains the file
    Given the workspace folder "file:///ws"
    And the workspace folder "file:///ws/app"
    When the graph is anchored at "file:///ws/app/features/a.feature"
    Then the workspace scope is "file:///ws/app"
    And the scopes on offer are "file, folder, workspace"

  Scenario: A file outside every workspace folder has no workspace scope
    Given the workspace folder "file:///ws"
    When the graph is anchored at "file:///elsewhere/orders/a.feature"
    Then the scopes on offer are "file, folder"
    And the folder scope is watched for changes at "file:///elsewhere/orders"

  Scenario: A scope inside the workspace needs no watcher of its own
    Given the workspace folder "file:///ws"
    When the graph is anchored at "file:///ws/orders/a.feature"
    Then the folder scope needs no watcher of its own
