@domain:journeys
Feature: Reopening any screen on a device that has opened the app before
  When a person reopens a screen on a device that has opened the app before, they want it to
  appear in one piece, with nothing on it moving, so they can use it at once.

  Rule: Every screen appears without anything moving on a device that has opened the app before
    No counter-example: every screen of the app must open without anything moving.

    Scenario: A person reopens each screen of the app without anything moving
      Given the app has been opened on a fresh device
      When they reopen each screen of the app
      Then nothing on any screen moved while it opened
