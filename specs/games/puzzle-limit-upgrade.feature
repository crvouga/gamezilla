@domain:games
Feature: View usage at the daily puzzle limit
  Players who reach the daily rated puzzle limit can see when their allowance
  resets and whether extra puzzles are available.

  Rule: Reaching the daily puzzle limit offers a route to Usage
    No counter-example: Every guest at the limit is offered the Usage screen.

    Scenario: A guest at the daily limit can view usage
      Given Alice is a guest who has finished today's last allowed puzzle
      When Alice asks for another puzzle
      Then Alice is told no new puzzle can start because today's allowance is used within 15 seconds
      And Alice is offered the Usage screen for more puzzles
