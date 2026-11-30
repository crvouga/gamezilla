@domain:games
Feature: Follow adding puzzles
  When puzzles of the game are being added, the team wants to follow what
  has happened, so they can see how far adding has got and keep the puzzles
  that are already available. It holds for every game that offers a puzzle
  file.

  Rule: The team can see the puzzles added so far before an addition finishes
    No counter-example: accepted puzzles stay available even when adding the rest fails.

    Scenario: Accepted and broken puzzles appear while the addition continues
      Given Alice is on the team for this environment
      And this environment is adding puzzles
      When this environment adds some of the puzzles
      Then Alice sees 3 puzzles added and 2 broken puzzles
      And Alice sees that this environment is adding puzzles

    Scenario: A failure keeps the puzzles already added
      Given Alice is on the team for this environment
      And this environment has added some puzzles and is adding more
      When this environment fails to add puzzles
      Then Alice is told adding puzzles failed and why
      And the puzzles already added remain available to solvers

  Rule: Returning online shows the current outcome
    No counter-example: an offline device keeps the last outcome it saw until its connection returns.

    Scenario: Puzzles added while offline appear on return
      Given Alice is on the team for this environment
      And some puzzles were added while Alice was offline
      When Alice's device comes back online
      Then Alice sees 3 puzzles added and 2 broken puzzles
      And Alice sees that this environment is adding puzzles

    Scenario: A stop made while offline appears on return
      Given Alice is on the team for this environment
      And adding puzzles stopped while Alice was offline
      When Alice's device comes back online
      Then Alice sees that this environment stopped adding puzzles

    Scenario: An offline device keeps the earlier outcome while following an addition
      Given Alice is on the team for this environment
      And some puzzles were added while Alice was offline
      When Alice follows adding puzzles to this environment
      Then Alice sees 0 puzzles added and 0 broken puzzles
      And Alice sees that this environment is adding puzzles
