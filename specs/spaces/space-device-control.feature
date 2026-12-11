@domain:spaces
Feature: One controlling device per person in a space
  When a person opens the same space on several devices, they want one
  device to act for them and the others to mirror shared play.
  Supported solo play remains available offline on the controlling device.
  Offline mirroring devices cannot take control or queue shared changes.
  After a handoff, older offline changes cannot alter shared play, even
  if the old device later takes control again. Competing handoffs can only
  replace the control each request saw; two requests based on the same
  control have exactly one winner.

  Rule: The first connected viewing device controls until an explicit handoff

    Scenario: Another device mirrors the person's space
      Given Alice is hosting a space that Bob joined from the link
      When Alice returns to their space on another device
      Then Alice's phone is her controlling device in the space
      And Alice's other device says another device controls
      And Bob sees Alice once in the space's presence

    Scenario: Use this device transfers control
      Given Alice is hosting a space that Bob joined from the link
      And Alice's other device is in the space
      When Alice chooses Use this device on her other device
      Then Alice's other device is her controlling device in the space
      And Alice's phone says another device controls
      And Bob sees Alice once in the space's presence

  Rule: Losing or restoring a connection never transfers control

    Scenario: The remaining connected device needs an explicit handoff
      Given Alice is hosting a space that Bob joined from the link
      And Alice's other device is in the space
      When Alice's phone loses the connection
      Then Alice's phone is her controlling device in the space
      And Alice's other device says another device controls

    Scenario: A connected device takes over while the controlling device is offline
      Given Alice is hosting a space that Bob joined from the link
      And Alice's other device is in the space
      And Alice's phone is offline
      When Alice chooses Use this device on her other device
      Then Alice's other device is her controlling device in the space

    Scenario: The old controlling device reconnects as a mirror
      Given Alice is hosting a space that Bob joined from the link
      And Alice's other device is in the space
      And Alice's phone is offline
      And Alice chooses Use this device on her other device
      When the connection comes back
      Then Alice's other device is her controlling device in the space
      And Alice's phone says another device controls

  Rule: Reopening the same device preserves its control

    Scenario: The controlling phone reopens offline
      Given Alice is hosting a space that Bob joined from the link
      And Alice's other device is in the space
      And Alice's phone is offline
      And Alice has closed and reopened the app
      Then Alice's phone is her controlling device in the space
      And Alice's other device says another device controls

    Scenario: A space created offline keeps its original controlling device
      Given Alice is hosting a space created offline
      And the connection has come back
      When Alice returns to their space on another device
      Then Alice's phone is her controlling device in the space
      And Alice's other device says another device controls

  Rule: An offline mirroring device cannot take control

    Scenario: Use this device needs a connection
      Given Alice is hosting a space that Bob joined from the link
      And Alice's other device is in the space
      And Alice's other device is offline
      When Alice tries Use this device on her other device
      Then Alice's other device is told taking control needs a connection
      And Alice's phone is her controlling device in the space

    Scenario: Reconnecting does not complete a refused offline handoff
      Given Alice is hosting a space that Bob joined from the link
      And Alice's other device is in the space
      And Alice's other device is offline
      And Alice tries Use this device on her other device
      When the connection comes back
      Then Alice's phone is her controlling device in the space
      And Alice's other device says another device controls
