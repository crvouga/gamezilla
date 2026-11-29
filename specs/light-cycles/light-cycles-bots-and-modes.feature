@domain:light-cycles
Feature: Ride against bots or find players for a mode
  When Alice wants a game of Light Cycles, she wants bots or other people to ride against in the mode she picks, so she can play with or without anyone else and with or without a connection.

  Rule: Bots ride only in practice, where every rider but the practising person's is a bot

    Scenario: Practice gives every other rider a bot
      When Alice starts Light Cycles Trio practice against a medium bot
      Then Alice sees Nova shown as a medium bot

    Scenario: Nobody steers a rider a bot rides
      Given Alice's Light Cycles Trio practice is under way with a hard bot riding Nova
      When Alice steers Nova up
      Then Alice cannot steer Nova because a bot rides it

    Scenario: A bot cannot ride in a game session with people
      Given Alice has created a Light Cycles Trio game session
      When Alice chooses a hard bot to ride Nova
      Then Alice cannot choose a bot to ride Nova

  Rule: In practice the bots' levels are chosen before the game starts, and each bot is shown as a bot with its level

    Scenario Outline: A bot of each level rides Nova
      Given Alice is setting up Light Cycles Trio practice
      When Alice chooses a <level> bot to ride Nova
      Then Alice sees Nova shown as a <level> bot

      Examples:
        | level  |
        | easy   |
        | medium |
        | hard   |

    Scenario Outline: The bots cannot change once the game has started
      Given Alice's Light Cycles Trio practice is <stage>
      When Alice chooses a hard bot to ride Nova
      Then Nova is still shown as a medium bot

      Examples:
        | stage     |
        | under way |
        | finished  |

  Rule: A bot steers its rider, and the rider crashes, by the same rules as a person's rider

    Background:
      Given Alice's Light Cycles Trio practice has a medium bot riding Ember at column 20, row 10 heading left

    Scenario: A bot never turns its rider straight back
      When the bot steers Ember
      Then Ember's next step is up, down or left

    @regression:device-arena-recovery-after-clean-close
    Scenario: A boxed-in bot rider crashes like any rider
      Given trails cover column 19, row 10, column 20, row 9 and column 20, row 11
      When the riders take their next step
      Then Ember has crashed and is still at column 20, row 10

  Rule: Practice against bots needs no connection and stays on its own device

    Scenario: Practice begins without a connection
      Given Alice is offline
      When Alice starts Light Cycles Duel practice against a medium bot
      Then the first round counts down with Alice riding Comet and the bot riding Ember

    Scenario: Practice keeps Alice riding without a connection
      Given Alice is offline
      And Alice's Light Cycles Duel practice is riding with Comet at column 5, row 14 heading right
      When 3 seconds pass
      Then Comet is at column 35, row 14 heading right
      And Alice can steer Comet

    @regression:game-session-navigation-offline-or-watching
    Scenario: Practice reaches a victory without a connection
      Given Alice is offline
      And Alice's Light Cycles Duel practice has Comet on 2 round wins against a hard bot with a target score of 3
      When Ember crashes
      Then Alice sees Comet, ridden by Alice, won the Light Cycles game

    Scenario Outline: Starting practice again changes nothing
      Given Alice's Light Cycles Duel practice is <stage>
      When Alice starts Light Cycles Duel practice against a medium bot
      Then Alice's Light Cycles Duel practice is still <stage>

      Examples:
        | stage     |
        | under way |
        | finished  |

    Scenario: Practice cannot move to another device
      Given Alice is also signed in on another device
      And Alice's Light Cycles Duel practice is under way
      When Alice switches devices
      Then Alice cannot steer Comet from her other device because her practice stays on her first device
      And Alice can steer Comet

  Rule: People choose how many ride when they set up a game session or find players

    Scenario: Everyone in the space sees the mode the host chooses for a game session
      Given Bob has joined Alice's space
      When Alice chooses Light Cycles Trio for a game session
      Then Alice and Bob see Light Cycles Trio chosen for the game session

    Scenario: People finding players for the same mode ride together
      Given Alice, Bob and Carol are finding players for Light Cycles Trio
      When people are paired up
      Then Alice, Bob and Carol each ride a different one of Comet, Ember and Nova
      And the Light Cycles game has a target score of 3

    Scenario: People finding players for different modes are not paired up together
      Given Alice and Bob are finding players for Light Cycles Trio
      And Carol is finding players for Light Cycles Duel
      When people are paired up
      Then Alice, Bob and Carol are still finding players
