@domain:runtime @synthetic
Feature: Copies of what the app keeps
  When something goes wrong with what the app keeps for people, the team wants
  a recent copy it knows it can bring back, so nobody loses their account,
  games or progress.

  Rule: A copy of everything the app keeps is taken every day
    No counter-example: the team checks this from outside, and nothing a person does is refused.

    Scenario: A copy of everything the app keeps was taken within the last day
      Then a complete copy of everything the app keeps was taken within the last day
