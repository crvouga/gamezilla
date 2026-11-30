@domain:chess
Feature: Chess's puzzle file is a Lichess file
  When the team provides chess's puzzle file, they want only a Lichess file
  accepted, so every chess puzzle the team adds comes from a Lichess file.

  Background:
    Given Alice is on the team for this environment

  Rule: Only a Lichess file can be saved as chess's puzzle file

    Scenario: A Lichess file is saved as chess's puzzle file
      Given Alice has chosen the first Lichess file
      When Alice saves the chosen file
      Then Alice is offered to add puzzles from the saved Lichess file
      And this environment is not adding puzzles

    Scenario: A file that is not a Lichess file is refused with an explanation
      Given Alice has chosen a file that is not a Lichess file
      When Alice saves the chosen file
      Then Alice is told the file could not be saved and why
      And Alice is offered to choose a Lichess file
      And this environment is not adding puzzles
