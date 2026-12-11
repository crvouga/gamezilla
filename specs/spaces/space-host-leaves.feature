@domain:spaces
Feature: The host leaving stops the space
  When a host leaves their space, loses the connection or closes the app,
  everyone in it wants to know whether the space is still open, so people
  can tell leaving from being away.

  Rule: The host leaving stops the space and losing the connection or closing the app does not
    No counter-example: leaving always stops the host's space; closing the app or losing the connection never counts as leaving.

    Background:
      Given Alice is hosting a space that Bob joined from the link

    Scenario: When the host leaves, the space stops for everyone in it
      When Alice leaves the space
      Then Bob sees the space has stopped within 15 seconds
      And Alice is not in a space
      And Alice is not offered to leave the space
      And Bob is not offered to leave the space

    Scenario: A host who loses the connection still hosts the space when it comes back
      Given Alice has been without a connection for 5 minutes
      When the connection comes back
      Then Alice is in the space
      And Alice sees 2 people in the space within 20 seconds

    @regression:space-lobby-card-not-pressable
    Scenario: A host who closes the app still hosts the space on return
      Given Alice has closed and reopened the app
      When Alice returns to their space
      Then Alice is in the space
      And Bob sees 2 people in the space within 20 seconds

    Scenario: An offline host sees their space stop when they leave
      Given Alice is offline
      When Alice leaves the space
      Then Alice sees the space has stopped within 20 seconds
      And Bob is told the host is offline within 20 seconds

    Scenario: Returning after the offline host left tells the other person the space stopped
      Given Alice is offline
      And Alice has left the space
      When the connection comes back
      Then Bob sees the space has stopped within 20 seconds
      And Bob is not offered to join

  Rule: Other people are disconnected while the host is offline and the host keeps their space

    While verifying the host connection guests cannot play. A confirmed
    absence shows who is offline and that reconnection is automatic.
    Nobody inherits hosting. A guest's own lost connection takes priority
    over guesses about the host. The host can still use supported solo
    games offline. A returning host restores live status, not a new space.

    Background:
      Given Alice is hosting a space that Bob joined from the link

    @regression:space-host-offline-guests-stay
    Scenario: Losing the host's connection disconnects the other person
      When Alice loses the connection
      Then Alice is in the space
      And Alice sees 1 person in the space within 20 seconds
      And Bob is told the host is offline within 20 seconds
      And Bob is not offered to join

    Scenario: The host's return restores the same space and its people once
      Given Alice has lost the connection long enough to drop out of the space
      When the connection comes back
      Then Alice is in the space
      And Alice sees 2 people in the space within 20 seconds
      And Bob sees 2 people in the space within 20 seconds

    Scenario: A space stopped by its offline host stays stopped on return
      Given Alice is offline
      And Alice has stopped the space
      When the connection comes back
      Then Bob sees the space has stopped within 20 seconds
      And Bob is not offered to join

    Scenario: Returning to a stopped space offers no second departure or stop
      Given Alice has stopped the space
      And Alice is offline
      When the connection comes back
      Then Alice is not offered to stop the space
      And Alice is not offered to leave the space
      And Bob is not offered to leave the space
