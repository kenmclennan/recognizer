Feature: Scanning a repository

  A scan reads a repository's code into scans, then runs the sensors and describers a person asked for.

  Scenario: A current repository is not extracted again
    Given a repository with Alpha files
    And its Alpha scan is current at the repository's commit
    When an incremental scan runs
    Then nothing is extracted
    And the scan finishes

  Scenario: A full scan extracts every detected language
    Given a repository with Alpha files and Beta files
    When a full scan runs
    Then Alpha and Beta are extracted
    And the Alpha scan is written to the cache
    And the Beta scan is written to the cache
    And the scan finishes

  Scenario: A language whose scanner fails fails the scan
    Given a repository with Alpha files and Beta files
    And an old Alpha scan is in the cache
    And the Alpha scanner fails
    When a full scan runs
    Then the Alpha entry is reported as failed
    And the old Alpha scan is kept
    And the Beta scan is written to the cache
    And the summary lists Alpha as failed and Beta as ok
    And the scan fails

  Scenario: A language whose configured scanner is not installed fails without running a scanner
    Given a repository with Alpha files and Beta files
    And the config names the scanner "gone" for Alpha
    When a full scan runs
    Then the Alpha entry fails with the reason not-installed
    And only Beta is extracted
    And the scan fails

  Scenario: A language whose configured scanner does not claim it fails without running a scanner
    Given a repository with Alpha files and Beta files
    And the config names the scanner "beta" for Alpha
    When a full scan runs
    Then the Alpha entry fails with the reason invalid-choice
    And only Beta is extracted
    And the scan fails

  Scenario: A scanner on an unsupported protocol fails its language without running
    Given a repository with Alpha files and Beta files
    And the Alpha scanner speaks protocol 5
    When a full scan runs
    Then the Alpha entry fails with the reason unsupported-protocol
    And the Alpha entry's reason ends with "speaks protocol 5 and recognizer supports protocols 6 and 7: install install alpha"
    And only Beta is extracted
    And the scan fails

  Scenario: A scanner on the previous protocol is noted once and still runs
    Given a repository with Alpha files and Beta files
    And the Alpha scanner speaks protocol 6
    When a full scan runs
    Then the scan said "alpha-scanner speaks the previous protocol 6: install install alpha" once
    And Alpha and Beta are extracted with the scanners alpha and beta

  Scenario: A current scan asks no version of a language with no scanner choice
    Given a repository with Alpha files and Beta files
    And its Alpha scan is current at the repository's commit
    And its Beta scan is current at the repository's commit
    And the config names the scanner "gone" for Alpha
    When an incremental scan runs
    Then only the Beta scanner is asked its version

  Scenario: Each language is extracted with the scanner chosen for it
    Given a repository with Alpha files and Beta files
    When a full scan runs
    Then Alpha and Beta are extracted with the scanners alpha and beta

  Scenario: A ticked sensor runs after extraction and an unticked one does not
    Given a repository with Alpha files
    And a Tally sensor and a Margin sensor are registered
    When a full scan runs ticking the Tally sensor
    Then the Tally sensor runs after Alpha is extracted
    And the Margin sensor does not run

  Scenario: A sensor that runs tests receives only the suites the request chose
    Given a repository with Alpha files
    And the suites "unit" and "slow" are configured
    And a Tally sensor that runs tests and a Margin sensor that does not are registered
    When a full scan runs ticking both sensors with the suite "unit" for the Tally sensor
    Then the Tally sensor receives only the suite "unit"
    And the Margin sensor receives no suites

  Scenario: A costly description asks first and describes nothing when declined
    Given a repository with Alpha files
    And a Quill describer is registered
    And describing would cost 8 dollars
    And the person declines to confirm
    When a full scan runs describing everything with confirmation above 5 dollars
    Then confirmation is asked
    And nothing is described
    And the scan finishes

  Scenario: A description under the limit is not asked about
    Given a repository with Alpha files
    And a Quill describer is registered
    And describing would cost 3 dollars
    When a full scan runs describing everything with confirmation above 5 dollars
    Then confirmation is not asked
    And every module is described
    And the scan finishes

  Scenario: A scan that describes a stale file writes its line
    Given a repository with Alpha files
    And a Quill describer is registered
    When a full scan runs describing everything
    Then every module is described
    And each described module has its line saved
    And the scan reports the described count
    And the scan finishes

  Scenario: A preflight gap refuses the scan before any sensor runs
    Given a repository with Alpha files
    And a Pencil sensor and a Ruler sensor are registered whose programs do not start
    When a full scan runs ticking the Pencil and Ruler sensors
    Then the scan is refused by preflight
    And the gaps "sensors:missing:pencil" and "sensors:missing:ruler" are reported
    And neither the Pencil sensor nor the Ruler sensor runs

  Scenario: A scan started while another runs is refused
    Given a repository with Alpha files
    And a Tally sensor is registered and held while it runs
    And a scan ticking the Tally sensor is running
    When a second scan starts
    Then the second scan is refused because another scan holds the lock
    And the first scan's lock is untouched
    And the status reports a scan running in the running phase

  Scenario: Stopping a scan stops the running sensor and releases the lock
    Given a repository with Alpha files
    And a Tally sensor is registered and held while it runs
    And a scan ticking the Tally sensor is running
    When the scan is stopped
    Then the Tally sensor's process is stopped
    And the lock is released
    And the scan ends stopped

  Scenario: The summary lists each phase that ran and the files removed
    Given a repository with Alpha files
    And an old Gamma scan is in the cache
    And a Tally sensor is registered
    When a full scan runs ticking the Tally sensor
    Then the summary lists the extract phase with the Alpha entry
    And the summary lists the sense phase with the Tally entry
    And the summary lists the old Gamma scan as removed

  Scenario: A request the checks refuse starts nothing
    Given a repository with Alpha files
    And a Tally sensor is registered
    When a full scan runs with an empty module scope
    Then the scan fails as an invalid request saying the file scope is empty
    And nothing is extracted

  Scenario: A sensor with a manifest gets neither line
    Given a repository with Alpha files
    And the suites "unit" and "slow" are configured
    And a Mine sensor that runs tests is registered with a manifest
    When a full scan runs ticking the Mine sensor
    Then the scan said no notice for "mine"
    And the scan did not say it did not measure "mine"
