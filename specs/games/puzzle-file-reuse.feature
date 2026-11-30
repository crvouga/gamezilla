@domain:games
Feature: Reuse the puzzle file across environments
  When another environment needs puzzles of the game, the team wants to reuse
  the game's saved puzzle file, so nobody has to provide the same puzzles
  again. It holds for every game that offers a puzzle file.

  Rule: A saved puzzle file can supply puzzles to every environment

    Scenario: Another environment can add puzzles from the saved puzzle file
      Given Alice is on the team for this environment
      And the team has saved a puzzle file in another environment
      When Alice adds puzzles to this environment
      Then Alice sees that this environment is adding puzzles
      And Alice is not asked to provide a puzzle file

    Scenario: Adding puzzles without a saved puzzle file asks for one
      Given Alice is on the team for this environment
      And no puzzle file has been saved
      When Alice tries to add puzzles to this environment
      Then Alice is asked to provide a puzzle file before adding puzzles
      And Alice is not offered to add puzzles
      And this environment is not adding puzzles

  Rule: The team provides the puzzle file only when none has been saved

    Scenario: Saving the first puzzle file makes it available for adding puzzles
      Given Alice is on the team for this environment
      And no puzzle file has been saved
      When Alice saves a puzzle file
      Then Alice is offered to add puzzles from the saved puzzle file
      And Alice is not asked to provide a puzzle file

    Scenario: A saved puzzle file is offered without asking for another
      Given Alice is on the team for this environment
      And the team has saved a puzzle file
      When Alice follows adding puzzles to this environment
      Then Alice is not offered to save another puzzle file
      And Alice is offered to add puzzles from the saved puzzle file

    Scenario: Saving without a connection asks the team to return online
      Given Alice is on the team for this environment
      And no puzzle file has been saved
      And Alice is offline
      When Alice saves a puzzle file
      Then Alice is told a connection is needed to save a puzzle file
      And this environment is not adding puzzles
