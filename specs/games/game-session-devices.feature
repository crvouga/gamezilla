@domain:games
Feature: One game session across a person's devices
  When a participant uses another device, they want the same side and game session there, so a second device cannot create a second turn or overwrite a finished result.

  Rule: The participating account holds the same side on each connected device

    Scenario: Another device sees the participant's current side
      Given Alice has a recently proven account
      And Alice and Bob have a game session after Alice's first move
      When Alice returns to the game session on another device
      Then it is Bob's turn on both of Alice's devices
      And both of Alice's devices keep her move and board
      And Alice's other device says another device controls

    Scenario: Only the controlling device can make the participant's move
      Given Alice has a recently proven account
      And Alice and Bob have a new game session
      And Alice has the game session open on another device
      And Alice's phone is her controlling device in the space
      When Alice makes her move on both devices at the same time
      Then the move list shows her move once
      And it is Bob's turn on both of Alice's devices
      And Alice's other device says another device controls

  Rule: Reconnecting a device shows the current game session without reviving its older board

    Scenario: Another device sees a resignation made while it was offline
      Given Alice has a recently proven account
      And Alice and Bob have a game session under way
      And Alice's other device is offline with the game session open
      And Bob has resigned the game session
      When Alice's other device comes back online
      Then both of Alice's devices show her victory by resignation

    Scenario: An offline second device cannot move after the first device finishes
      Given Alice has a recently proven account
      And Alice and Bob have a game session under way
      And Alice's other device is offline with the game session open
      And Bob has resigned the game session
      When Alice makes a move on her offline other device
      Then Alice's other device says another device controls
      And the finished game session is unchanged

  Rule: A handoff changes only the controlling device
    No counter-example: the mirroring device is refused by the first rule.

    Scenario: Use this device keeps the game, moves and side
      Given Alice has a recently proven account
      And Alice and Bob have a game session after Alice's first move
      And Alice has the game session open on another device
      When Alice chooses Use this device on her other device
      Then Alice's other device is her controlling device in the space
      And Alice's phone says another device controls
      And it is Bob's turn on both of Alice's devices
      And both of Alice's devices keep her move and board
