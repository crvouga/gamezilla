@domain:games
Feature: See matched games on a profile
  When people return to their profile, they want to see how their matched games went and how they and their opponents have done in those games.

  Rule: The profile counts only matched games the person played to a result, shows the five most recently started of those games first, and ranks the people who played in them by wins across all their finished matched games together

    People see the standings across all games first. Once they have finished matched games in two different games, they can choose either game to see just its standings. People with the same number of wins share a place.

    @regression:profile-match-labels-crash
    Scenario: A finished matched game appears in the winner's activity, totals and leaderboard
      Given Bob has resigned the matched game after their first moves
      When Alice opens their profile after playing
      Then Alice sees 1 finished matched game, 1 win and 0 draws on the profile
      And Alice sees a win in recent matched game activity
      And Alice sees Alice in place 1 with 1 win on the matched game leaderboard
      And Alice sees Bob in place 2 with 0 wins on the matched game leaderboard
      And Alice sees no choice of game on the matched game leaderboard

    Scenario: An aborted matched game leaves both the activity and leaderboard empty
      Given Alice's 5+0 matched game with Bob was aborted after her first move
      When Alice opens their profile after playing
      Then Alice sees 0 finished matched games, 0 wins and 0 draws on the profile
      And Alice sees no recent matched game activity
      And Alice sees no places on the matched game leaderboard
