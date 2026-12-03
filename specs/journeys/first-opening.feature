@domain:journeys
Feature: Using the app on a fresh device
  When a person opens the app on a fresh device, they want it to appear in
  one piece, with nothing on screen moving, so they can choose where to go.

  Rule: The app appears in one piece on a fresh device
    No counter-example: every opening on this device must appear without anything moving.

    Scenario: A person reaches Settings on a fresh device without anything moving
      When they open the app and choose Settings
      Then they can open Settings without seeing an opening screen
      And nothing on screen moved while the app opened
