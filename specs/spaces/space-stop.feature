@domain:spaces
Feature: Stop a space
  When a host stops their space, their friends want it gone from their lobby,
  so nobody keeps finding a space that is over.

  Rule: Stopping a space removes it from the lobby of everyone who could find it
    No counter-example: everyone who knows the space learns it stopped once connected.

    Scenario: When the host stops the space, a friend's lobby stops listing it
      Given Alice and Bob are friends
      And Alice is hosting a space that Bob joined from the lobby
      When Alice stops the space
      Then Bob's lobby stops listing Alice's space within 10 seconds

    @regression:space-stopped-friend-lobby-stale
    Scenario: An unjoined friend keeps a known stop when going offline
      Given Alice and Bob are friends
      And Alice is hosting a space
      And Bob is hosting a space
      And Alice has stopped the space
      And Bob is offline
      When Bob goes back to the lobby
      Then Bob's lobby stops listing Alice's space within 10 seconds
