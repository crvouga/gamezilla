@domain:games
Feature: Choose the game to add puzzles to
  When the team wants to add puzzles, they want to choose the game whose
  puzzles to add, so each game's puzzles come from its own puzzle file.

  Rule: The team is offered every game that offers a puzzle file, and no other game

    Scenario: A game that offers a puzzle file is offered for adding puzzles
      Given Alice is on the team for this environment
      And the game offers a puzzle file
      When Alice looks for a game to add puzzles to
      Then Alice is offered the game to add puzzles to

    Scenario: A game that offers no puzzle file is not offered for adding puzzles
      Given Alice is on the team for this environment
      And another game offers no puzzle file
      When Alice looks for a game to add puzzles to
      Then Alice is not offered another game to add puzzles to

    Scenario: With no game offering a puzzle file, no game is offered
      Given Alice is on the team for this environment
      And no game offers a puzzle file
      When Alice looks for a game to add puzzles to
      Then Alice is not offered any game to add puzzles to

    Scenario: A person outside the team is offered no game to add puzzles to
      Given Alice is signed in and not on the team for this environment
      When Alice looks for a game to add puzzles to
      Then Alice is told only the team can add or stop adding puzzles
      And Alice is not offered any game to add puzzles to

  Rule: Choosing a game opens adding that game's puzzles without starting to add them
    No counter-example: every game offered can be chosen; which games are offered, and to whom, is the first rule.

    Scenario: Choosing the game offers adding puzzles from its saved puzzle file
      Given Alice is on the team for this environment
      And the team has saved a puzzle file
      When Alice chooses the game to add puzzles to
      Then Alice is offered to add puzzles from the saved puzzle file
      And this environment is not adding puzzles
