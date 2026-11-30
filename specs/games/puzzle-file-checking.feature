@domain:games
Feature: Find the saved puzzle file
  When the team wants to add puzzles of the game, they want to know whether
  the game's puzzle file is available, so they can reuse it or provide it only
  when it is missing. It holds for every game that offers a puzzle file.

  Rule: Checking must finish before an unknown puzzle file is treated as missing

    Scenario: A completed check offers the file already saved by the team
      Given Alice is on the team for this environment
      And the team has saved a puzzle file
      And Alice is checking for the saved puzzle file
      When checking for the saved puzzle file finishes
      Then Alice is offered to add puzzles from the saved puzzle file
      And Alice is not asked to provide a puzzle file

    Scenario: Checking a previously seen file waits before offering to add puzzles
      Given Alice is on the team for this environment
      And Alice has seen the saved puzzle file
      And Alice is checking for the saved puzzle file
      When Alice follows adding puzzles to this environment
      Then Alice still sees the same saved puzzle file
      And Alice is told the saved puzzle file is being checked
      And Alice is not offered to add puzzles
      And Alice is not offered to check for the saved puzzle file again

    Scenario: An unfinished check does not ask the team for another file
      Given Alice is on the team for this environment
      And checking for the saved puzzle file has not finished
      When Alice follows adding puzzles to this environment
      Then Alice is told the saved puzzle file is being checked
      And Alice is not asked to provide a puzzle file
      And Alice is not offered to add puzzles
      And Alice is not offered to check for the saved puzzle file again

    Scenario: A failed check explains the failure without asking for another file
      Given Alice is on the team for this environment
      And checking for the saved puzzle file has failed
      When Alice follows adding puzzles to this environment
      Then Alice is told the saved puzzle file could not be checked
      And Alice is offered to check for the saved puzzle file again
      And Alice is not asked to provide a puzzle file
      And this environment is not adding puzzles

  Rule: Checking again can recover either a saved file or a missing file

    Scenario: Checking again finds the file saved by the team
      Given Alice is on the team for this environment
      And Alice could not check for the saved puzzle file
      And the team has saved a puzzle file
      When Alice checks for the saved puzzle file again
      Then Alice is offered to add puzzles from the saved puzzle file
      And Alice is not asked to provide a puzzle file

    Scenario: Checking again confirms that the first file is still needed
      Given Alice is on the team for this environment
      And Alice could not check for the saved puzzle file
      And no puzzle file has been saved
      When Alice checks for the saved puzzle file again
      Then Alice is asked to provide a puzzle file before adding puzzles
      And this environment is not adding puzzles

    Scenario: Another failed check leaves checking again available
      Given Alice is on the team for this environment
      And checking for the saved puzzle file keeps failing
      When Alice checks for the saved puzzle file again
      Then Alice is told the saved puzzle file could not be checked
      And Alice is offered to check for the saved puzzle file again
      And Alice is not asked to provide a puzzle file

    Scenario: Finding the saved file replaces an earlier first-file choice
      Given Alice is on the team for this environment
      And Alice has chosen the first puzzle file
      And the team has since saved a puzzle file in another environment
      When Alice checks for the saved puzzle file again
      Then Alice is offered the puzzle file already saved by the team
      And Alice is not offered to save another puzzle file

    Scenario: A failed later check keeps the file the team already saw
      Given Alice is on the team for this environment
      And Alice has seen the saved puzzle file
      And checking for the saved puzzle file has failed
      When Alice checks for the saved puzzle file again
      Then Alice still sees the same saved puzzle file
      And Alice is told the saved puzzle file could not be checked
      And Alice is not offered to save another puzzle file

  Rule: Checking needs a connection and team access

    Scenario: An offline first opening does not assume that the file is missing
      Given Alice is on the team for this environment
      And Alice has no previous puzzle file check
      And Alice is offline
      When Alice follows adding puzzles to this environment
      Then Alice is told a connection is needed to check for the saved puzzle file
      And Alice is not asked to provide a puzzle file

    Scenario: Checking again while offline keeps the last known file
      Given Alice is on the team for this environment
      And Alice has seen the saved puzzle file
      And Alice is offline
      When Alice checks for the saved puzzle file again
      Then Alice is told a connection is needed to check for the saved puzzle file
      And Alice still sees the same saved puzzle file

    Scenario: Returning online finds a file saved in another environment
      Given Alice is on the team for this environment
      And Alice could not check for the saved puzzle file while offline
      And the team has saved a puzzle file in another environment
      When Alice's device comes back online
      Then Alice is offered to add puzzles from the saved puzzle file
      And Alice is not asked to provide a puzzle file

    Scenario: A person outside the team cannot see or provide the shared file
      Given Alice is signed in and not on the team for this environment
      When Alice follows adding puzzles to this environment
      Then Alice is told only the team can add or stop adding puzzles
      And Alice is not shown the saved puzzle file
      And Alice is not offered to save a puzzle file
