@domain:spaces
Feature: Losing the connection in a space
  When people leave a space, drop out of it, close the app or come back,
  everyone wants its presence to stay true, so nobody shows twice and nobody
  lingers after they have gone.

  Background:
    Given Alice is hosting a space that Bob joined from the link

  Rule: Nobody lingers after they have gone
    A guest losing their last connection does not stop the space or
    surrender their membership. Show disconnected guests by name outside
    the live count, not as idle, removed or voluntarily gone. Clear the
    notice on return or departure. Never infer guest outages from stale
    presence while this device or the host is disconnected.

    Activity names the person who chose or cleared the game. A returning
    guest is announced once, not once per device. Leaving while offline
    must not trigger a return announcement on the next presence update.
    No counter-example: leaving or losing the connection always stops showing the person as present.

    Scenario: Someone stops showing as there after losing the connection
      When Bob loses the connection
      Then Alice sees 1 person in the space within 20 seconds

    Scenario: Leaving after coming back leaves no trace
      Given Bob has come back to the space after closing the app
      When Bob leaves the space
      Then Alice sees 1 person in the space within 20 seconds

  Rule: Nobody appears twice
    No counter-example: presence counts each person once; returning does not create another person.

    Scenario: Someone whose connection comes back is there once
      Given Bob has lost the connection long enough to drop out of the space
      When the connection comes back
      Then Alice sees 2 people in the space within 20 seconds
      And Bob sees 2 people in the space within 20 seconds

    Scenario: Closing the app and coming back returns Bob to the space once
      Given Bob has closed and reopened the app
      When Bob opens the space link again
      Then Bob is in the space
      And Alice sees 2 people in the space within 20 seconds

  Rule: Someone away when the space stops finds out when they are back
    No counter-example: coming back cannot reopen a stopped space.

    Scenario: Someone offline when the space stops learns it stopped once back online
      Given Bob has lost the connection long enough to drop out of the space
      And Alice has stopped the space
      When the connection comes back
      Then Bob sees the space has stopped within 20 seconds
      And Bob is not offered to join

  Rule: Presence in someone else's space is unavailable without a connection
    No counter-example: someone in another person's space never sees old presence described as current.

    @regression:space-offline-presence-stale
    Scenario: Someone away does not see old presence as current
      When Bob loses the connection
      Then Bob sees 0 people in the space within 20 seconds
