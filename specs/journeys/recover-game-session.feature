@domain:journeys
Feature: Change games while a game session is being set up
  A host who chooses another game cancels the earlier game's setup and plays the game they chose.

  Rule: Choosing another game cancels the game session being set up
    No counter-example: no choice of another game keeps the earlier game's setup waiting in the space.

    @regression:game-session-hidden-by-game-choice
    Scenario: A host chooses Pong while Quoridor is being set up and plays Pong against a bot
      Given a host has set up Quoridor with an open second seat on a fresh device
      When they choose Pong and reopen their space
      Then they can start Pong against a bot
      And choosing the Pong bot brings them to their paddle on the court
