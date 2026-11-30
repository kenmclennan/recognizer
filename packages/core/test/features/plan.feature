Feature: Planning a scan

  A plan says which phases and files a scan would run, without running anything.

  Scenario: A rescan plans every ticked phase over the whole scope
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    When a rescan is planned
    Then the plan names Tally and Margin
    And the plan covers 3 files

  Scenario: A bring plan names only what has a gap
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    And Tally is current on every file
    And Margin is out of date on one file
    When a bring is planned
    Then the plan names Margin
    And the plan does not name Tally

  Scenario: A sensor never run here is planned even with no gap
    Given a planned repository with no files
    And Tally and Margin sensors are registered and ticked
    When a bring is planned
    Then the plan names Tally and Margin
    And the plan lists Tally and Margin as never run

  Scenario: A ticked name no sensor registers is dropped and reported
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    And Ghost is ticked but no sensor registers it
    When a rescan is planned
    Then the plan names Tally and Margin
    And Ghost is dropped

  Scenario: Nothing out of date plans nothing and is idle
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    And Tally is current on every file
    And Margin is current on every file
    When a bring is planned
    Then the plan names no sensor
    And the plan is idle

  Scenario: An edit to a measured file puts the sensor in the plan with a gap
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    And Tally is current on every file
    And Margin is current on every file
    And b.py has been edited since the scan
    When a bring is planned
    Then the plan names Tally and Margin
    And Tally has a gap of b.py

  Scenario: A scanned repository with a sensor with no result plans it with every file as its gap and lists it as not never run
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    And Tally is current on every file
    When a bring is planned
    Then the plan names Margin
    And the plan lists no sensor as never run
    And Margin has a gap of a.py, b.py and c.py

  Scenario: A branch switch alone leaves a sensor with no measured change current
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    And Tally is current on every file
    And Margin is current on every file
    And the branch was switched leaving every file unchanged
    When a bring is planned
    Then Tally has no gap
    And Margin has no gap

  Scenario: An added file puts a sensor with a result in the plan with a gap
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    And Tally is current on every file
    And Margin is current on every file
    And n.py has been added since the scan
    When a bring is planned
    Then the plan names Tally and Margin
    And Tally has a gap of n.py

  Scenario: An added file gives sensors that are not scoped no scan module list
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    And Tally is current on every file
    And Margin is current on every file
    And n.py has been added since the scan
    When a bring is planned
    Then the plan names Tally and Margin
    And the plan has no scan module list

  Scenario: A branch switch with no added files leaves a sensor current
    Given a planned repository with three files
    And Tally and Margin sensors are registered and ticked
    And Tally is current on every file
    And the branch was switched leaving every file unchanged
    When a bring is planned
    Then Tally has no gap
