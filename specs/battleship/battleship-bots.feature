@domain:battleship
Feature: Play Battleship with bots
  When Alice chooses a bot, she wants another player at her chosen difficulty that places its own fleet and shoots fairly, so she can play against it.

  Rule: A bot of every difficulty places a complete fleet and is ready by itself when the game session starts
    No counter-example: a bot never waits for anyone to place its fleet.

    Scenario Outline: A bot is ready with a complete fleet when the game session starts
      Given Alice is ready for a game session of Battleship against the <difficulty> bot
      When Alice starts the game session
      Then the Battleship bot is ready with a complete fleet
      And Alice has the Battleship turn

      Examples:
        | difficulty |
        | Easy       |
        | Medium     |
        | Hard       |
