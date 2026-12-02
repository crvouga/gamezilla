@domain:games
Feature: Hear a game as it is played
  When Alice plays a game with her sounds on, Alice wants to hear each move and how the game ends, so she can follow the game without watching every change on the board.

  Rule: A person with sounds on hears the sounds the game gives each move, their own and their opponent's

    Scenario: Alice hears the sounds her own move is given
      Given Alice has turned sounds on
      And Alice has the first side against Bob in a new matched game
      When Alice makes her first move
      Then Alice hears the sounds the game gives her first move

    Scenario: Alice hears the sounds her opponent's move is given
      Given Alice has turned sounds on
      And Alice has made her first move in a new matched game against Bob
      When Bob makes his first move
      Then Alice hears the sounds the game gives Bob's first move

    Scenario: A person with sounds off hears no move
      Given Alice has turned sounds off
      And Alice has the first side against Bob in a new matched game
      When Alice makes her first move
      Then Alice cannot hear the game while the app's sounds are off

  Rule: A person with sounds on hears when an opponent is found for them

    Scenario: Alice hears that an opponent is found
      Given Alice has turned sounds on
      And Alice and Bob are seeking an opponent for the game
      When they are paired
      Then Alice hears the sound of an opponent found

    Scenario: A person with sounds off hears no opponent found
      Given Alice has turned sounds off
      And Alice and Bob are seeking an opponent for the game
      When they are paired
      Then Alice cannot hear the game while the app's sounds are off

  Rule: A person with sounds on hears how the game ended for them

    Scenario: The winner hears a victory
      Given Alice has turned sounds on
      And Alice has the first side against Bob in a matched game one move from her victory
      When Alice makes the winning move
      Then Alice hears the sound of a victory

    Scenario: The other person hears a game lost
      Given Bob has turned sounds on
      And Alice has the first side against Bob in a matched game one move from her victory
      When Alice makes the winning move
      Then Bob hears the sound of a game lost

    Scenario: A person who resigns hears a resignation
      Given Bob has turned sounds on
      And Alice has the first side against Bob in a 5+0 matched game after their first moves
      When Bob resigns the matched game
      Then Bob hears the sound of a resignation

    Scenario: The person who offered a draw hears the draw when it is accepted
      Given Alice has turned sounds on
      And Alice has offered Bob a draw in their matched game
      When Bob accepts the draw
      Then Alice hears the sound of a draw

    Scenario: The person who accepts a draw hears the draw
      Given Bob has turned sounds on
      And Alice has offered Bob a draw in their matched game
      When Bob accepts the draw
      Then Bob hears the sound of a draw

    Scenario: A person with sounds off hears no result
      Given Alice has turned sounds off
      And Alice has the first side against Bob in a matched game one move from her victory
      When Alice makes the winning move
      Then Alice cannot hear the game while the app's sounds are off
