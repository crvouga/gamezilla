@domain:games
Feature: See matched games on a profile
  When people return to their profile, they want to see how their matches went and how they and their opponents have done in those games.

  Rule: The profile counts only matched games the person played to a result, shows the five most recently started of those games first, and ranks the people who played in them by wins across all their finished matches together

    Scenario: A finished match appears in the winner's activity, totals and leaderboard
      Given Bob has resigned the matched game after their first moves
      When Alice opens their profile after playing
      Then Alice sees 1 finished match, 1 win and 0 draws on the profile
      And Alice sees a win in recent match activity
      And Alice sees Alice in place 1 with 1 win on the match leaderboard
      And Alice sees Bob in place 2 with 0 wins on the match leaderboard

    Scenario: An aborted match leaves both the activity and leaderboard empty
      Given Alice's 5+0 matched game with Bob was aborted after her first move
      When Alice opens their profile after playing
      Then Alice sees 0 finished matches, 0 wins and 0 draws on the profile
      And Alice sees no recent match activity
      And Alice sees no places on the match leaderboard
