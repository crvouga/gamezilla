@domain:friends
Feature: Hear friends go live and stop being live
  When Alice has her friends list open with her sounds on, Alice wants to hear
  when a friend goes live or stops being live, so she notices her friends
  coming and going without watching the list.

  Background:
    Given Alice and Bob are friends

  Rule: A friend going live is heard while Alice has her friends list open

    Scenario: A friend going live is heard
      Given Alice has turned sounds on
      And Alice is viewing their friends list with Bob in it
      When Bob starts a space
      Then Alice hears Bob go live

    Scenario: A friend who is already live when Alice opens her friends list is not heard
      Given Bob is hosting a space
      And Alice has turned sounds on
      When Alice opens their friends list
      Then Alice's friends list shows Bob as live within 15 seconds
      And Alice does not hear Bob go live

  Rule: A friend who stops being live is heard while Alice has her friends list open
    No counter-example: a friend who was never live has nothing to stop, as the first rule's silence shows.

    Scenario: A friend stopping their space is heard
      Given Bob is hosting a space
      And Alice has turned sounds on
      And Alice's friends list shows Bob as live
      When Bob stops the space
      Then Alice hears Bob stop being live

  Rule: Nothing is heard while sounds are off

    Scenario: A friend going live is silent with sounds off
      Given Alice has turned sounds off
      And Alice is viewing their friends list with Bob in it
      When Bob starts a space
      Then Alice's friends list shows Bob as live within 15 seconds
      And Alice's app stays silent
