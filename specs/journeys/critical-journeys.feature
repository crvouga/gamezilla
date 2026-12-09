@domain:journeys
Feature: Critical journeys
  When a person reaches for what they rely on most (opening the app, signing
  in and out, hosting a space, solving a puzzle, searching for people, seeing
  what Plus offers), they want it to work every time, so no critical journey
  ever breaks anywhere people use the app.

  Rule: The app's critical journeys reach their promised outcomes

    Scenario: The app opens past its opening screen onto the tabs
      When a person opens the app on a fresh device
      Then the app gets past its opening screen onto the tabs

    Scenario: Signing in with Google hands the person to Google with the way back
      Given a person opens the app on a fresh device
      When they start signing in with Google
      Then Google is asked to sign them in and send them back to the app

    Scenario: A signed-in person can sign out
      Given a person is signed in on a fresh device
      When they sign out of their account
      Then their account offers to sign in again

    Scenario: A person hosts a space and stops it
      Given a person is signed in on a fresh device
      When they host a space
      Then the space offers games to play
      When they stop the space
      Then the space shows it has stopped

    Scenario: A chess puzzle started in a space is ready to play
      Given a person is signed in on a fresh device
      And they are hosting a space
      When they start a chess puzzle in the space
      Then a puzzle board is laid out and ready to play

    Scenario: A person changes their avatar and the change is kept
      Given a person is signed in on a fresh device
      When they save a new avatar
      Then editing their avatar again shows the new one

    Scenario: Searching for people finishes with an answer
      Given a person is signed in on a fresh device
      When they search for people with a name nobody has
      Then the search finishes with no results

    Scenario: A guest solves a puzzle and the next one is ready
      Given a person opens the app on a fresh device
      And they are hosting a space
      And they have started a chess puzzle in the space
      When they solve the puzzle
      Then the next puzzle is ready to play

    Scenario: A signed-in person can see what Plus offers
      Given a person is signed in on a fresh device
      When they look at the billing plans
      Then Plus is offered at its monthly and yearly prices
