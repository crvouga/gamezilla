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

  Normal control needs no badge, even with several devices connected.
  Mirrors show Spectating and Take over. During play a mirror shows the
  board and whose turn it is, not a personal turn prompt or play commands.
  Every live board keeps an action bar for the person viewing it. A mirror
  can use the keyboard to reach the board and flip it where supported.
  These choices affect only that device. They never change seats, send
  moves, or transfer control. Spectating and Take over remain visible.
  The bottom bar uses the same icon and label layout for play and spectating,
  including on desktop. Each player name has its own line above seat details.
  Show available actions directly while they fit. Reserve a menu for
  overflow and keep draw responses visible. Resignation needs confirmation.
  Keyboard, touch and real-time inputs cannot queue up for a later takeover.
  Control is per person. It does not make someone the host or give them
  a turn. Only the host chooses the game. A guest can control their own actions, never
  the host's. A spectator sees shared changes and activity but cannot
  act on the board. Leaving or stopping is an account-level decision,
  not a way to close a mirror. Back and minimize remain available.

  A switch stays read-only until control is confirmed. A refusal keeps
  the previous controlling device and offers a retry. Reconnecting reads
  which device controls; it never retries a switch. A disconnected controller with a
  connected mirror is still one present person. Their mirror explains
  why play is waiting and offers a handoff. Other people see no device IDs.
  The two affected devices announce the switch for five seconds, then
  only the spectator keeps a badge. The former controller closes management
  dialogs. Spectators can still read activity and minimize the space.
  While play is disconnected even a guest's mirror offers account-wide
  Leave with confirmation; it never enables a handoff while paused.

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
