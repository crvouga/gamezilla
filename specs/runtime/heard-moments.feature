@domain:runtime
Feature: The app lets a person hear what happens around them
  When something happens around a person while the app is open, they want to
  hear it, so they notice it without looking at the app.

  Rule: A new notification is heard while the app is open

    Scenario: A new friend request is heard
      Given Alice and Bob are signed in
      And Alice has turned sounds on
      When Bob sends Alice a friend request from Alice's profile
      Then Alice hears a new notification arrive

    Scenario: A friend request already heard is not heard again when the app reopens
      Given Alice and Bob are signed in
      And Alice has turned sounds on
      And Bob has sent Alice a friend request from Alice's profile
      When Alice closes and reopens the app
      Then Alice has heard a new notification arrive once

    Scenario: A friend request Alice sends herself is not heard as a new notification for her
      Given Alice and Bob are signed in
      And Alice has turned sounds on
      When Alice sends Bob a friend request from Bob's profile
      Then Alice does not hear a new notification arrive

  Rule: A missing connection and its return are heard, but choosing to work offline is not

    Scenario: A missing connection is heard
      Given Alice has turned sounds on
      When Alice loses the connection
      Then Alice hears the connection is missing

    Scenario: The connection coming back is heard
      Given Alice has turned sounds on
      And Alice has been offline for 10 seconds
      When the connection comes back
      Then Alice hears the connection is back

    Scenario: Choosing to work offline is not heard as a missing connection
      Given Alice has turned sounds on
      When Alice chooses to work offline in Settings
      Then Alice does not hear the connection is missing

    Scenario: Stopping working offline is not heard as the connection coming back
      Given Alice has turned sounds on
      And Alice has chosen to work offline
      When Alice stops working offline in Settings
      Then Alice does not hear the connection is back

  Rule: Another person coming into or going out of Alice's space is heard

    Scenario: Someone joining the space is heard
      Given Alice is hosting a space
      And Alice has turned sounds on
      When Bob joins the space from the link
      Then Alice hears someone join the space

    Scenario: Someone leaving the space is heard
      Given Alice is hosting a space
      And Bob has joined the space from the link
      And Alice has turned sounds on
      When Bob leaves the space
      Then Alice hears someone leave the space

    Scenario: Alice joining a space is not heard as someone joining
      Given Bob is hosting a space
      And Alice has turned sounds on
      When Alice joins the space from the link
      Then Alice does not hear someone join the space

  Rule: Nothing around Alice is heard while sounds are off

    Scenario: A new friend request is silent with sounds off
      Given Alice and Bob are signed in
      And Alice has turned sounds off
      When Bob sends Alice a friend request from Alice's profile
      Then Alice's app stays silent

    Scenario: A missing connection is silent with sounds off
      Given Alice has turned sounds off
      When Alice loses the connection
      Then Alice's app stays silent

    Scenario: Someone joining the space is silent with sounds off
      Given Alice is hosting a space
      And Alice has turned sounds off
      When Bob joins the space from the link
      Then Alice's app stays silent
