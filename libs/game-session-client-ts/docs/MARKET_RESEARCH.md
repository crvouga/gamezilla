# Play a game with someone you know

Observed on 2026-11-27 in two supplied screenshots of [Chess.com for iOS](https://apps.apple.com/us/app/chess-play-and-learn/id329218549), published by Chess.com.

## Screens from the app

![Play a Friend in Chess.com for iOS](../../../docs/competitor-ui-catalog/chess-com-game-session-play-friend-1.png)

Play a Friend. Ways to reach someone lead as full-width rows. Under them, each friend is a row with a large picture, their name and one square button at the row's end that challenges them. A count sits beside the list's heading.

![Custom Game in Chess.com for iOS](../../../docs/competitor-ui-catalog/chess-com-game-session-setup-1.png)

Custom Game. The time control is the first control on the screen. The opponent follows as one row reading "vs" and a name. The remaining settings are rows with their value at the far end. The command that starts the game is docked at the foot, with one quieter command under it.

## Applying the comparison

A person arrives at Play a Friend wanting a particular opponent, so the people come first: the screen lists everyone else in the space, and one press opens a table and invites that person. The mark at the end of each row says a press acts at once. Open table stays the docked command for a table anyone in the space may join.

The lobby follows the challenge's reading order: the clock, then who plays (the people the viewer plays read "vs"), then the game's own options, with the next thing to do docked at the foot.

Inferred, not observed: that the challenge button sends at once, without a confirmation. Open questions: how a challenge to someone outside the space should work (a link, as their Send Challenge Link), and whether a list of friends who are not in the space belongs on this screen.

Verification: [`friend-challenge-one-press.test.ts`](../tests/friend-challenge-one-press.test.ts) and [`play-friend-entry.test.tsx`](../tests/play-friend-entry.test.tsx). The [competitor comparison](../../../pkgs/ui-root-harness-ts/storybook/competitor-screens.ts) pairs both screenshots with their stories.
