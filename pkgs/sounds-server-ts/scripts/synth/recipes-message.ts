import type { Recipe } from './kit';
import { bars, bells, click, cloth, recipe, softs, swish } from './kit';

const NOTIFICATIONS: readonly Recipe[] = [
  recipe('notifications.notification', 'message', 'A new notification', [
    ...bells(['A5', 'D6'], 110, 260),
  ]),
];

const SOCIAL: readonly Recipe[] = [
  recipe(
    'social.friendRequestReceived',
    'message',
    'A friend request arrives',
    [...bells(['F#5', 'A5'], 100, 260)]
  ),
  recipe(
    'social.friendRequestAccepted',
    'message',
    'A friend request is accepted',
    [
      ...bars(['D5', 'F#5', 'A5'], 80, 180),
      ...bells(['D6'], 0, 400, { startMs: 240 }),
    ]
  ),
  recipe('social.friendOnline', 'message', 'A friend started playing', [
    ...bells(['A5', 'D6'], 80, 200, { gain: 0.7 }),
  ]),
  recipe('social.friendOffline', 'message', 'A friend stopped playing', [
    ...softs(['D5', 'A4'], 90, 180, { gain: 0.7 }),
  ]),
  recipe(
    'social.friendRequestDeclined',
    'message',
    'A friend request is declined',
    [...softs(['A4', 'E4'], 110, 200)]
  ),
  recipe('social.roomJoined', 'message', 'You joined a room', [
    swish(900, 110, 40, { gain: 0.5 }),
    cloth(130, 55, 650, { gain: 0.7 }),
    ...softs(['A4'], 0, 75, { startMs: 20, gain: 0.45 }),
  ]),
  recipe('social.roomLeft', 'message', 'You left a room', [
    cloth(100, 55, 600, { gain: 0.7 }),
    ...softs(['D4'], 0, 80, { startMs: 18, gain: 0.45 }),
  ]),
  recipe('social.playerJoined', 'message', 'A player joined', [
    ...bars(['A5'], 0, 130),
    click(3400, 0, 0.3),
  ]),
  recipe('social.playerLeft', 'message', 'A player left', [
    ...softs(['E5'], 0, 110),
  ]),
];

const MULTIPLAYER: readonly Recipe[] = [
  recipe('multiplayer.matchmakingFound', 'message', 'An opponent was found', [
    ...bars(['D5', 'F#5', 'A5'], 80, 170),
    ...bells(['D6'], 0, 450, { startMs: 260 }),
  ]),
  recipe('multiplayer.countdownTick', 'play', 'One beat of a countdown', [
    ...bars(['A5'], 0, 60),
  ]),
  recipe('multiplayer.countdownFinal', 'play', 'The last beat of a countdown', [
    ...bars(['D6'], 0, 160, { brightness: 0.9 }),
    ...bells(['D6'], 0, 260, { gain: 0.5 }),
  ]),
  recipe('multiplayer.gameStarting', 'message', 'A game is about to begin', [
    swish(2200, 260, 180, { gain: 0.5 }),
    ...bars(['D5', 'A5', 'D6'], 90, 180, { startMs: 120 }),
  ]),
  recipe('multiplayer.gameEnded', 'message', 'A game has ended', [
    ...softs(['A4', 'F#4', 'D4'], 140, 260),
    ...bells(['D5'], 0, 400, { gain: 0.4 }),
  ]),
  recipe(
    'multiplayer.connectionRestored',
    'message',
    'The connection is back',
    [...bars(['D5', 'A5'], 70, 140)]
  ),
  recipe('multiplayer.disconnected', 'feedback', 'The connection dropped', [
    ...softs(['A4', 'D4'], 70, 130),
  ]),
  recipe(
    'multiplayer.spectatorJoined',
    'control',
    'A spectator started watching',
    [...bars(['E5'], 0, 100), click(3400, 0, 0.3)]
  ),
];

const CHAT: readonly Recipe[] = [];

const LOBBY: readonly Recipe[] = [];

const VOICE: readonly Recipe[] = [];

export const MESSAGE_RECIPES: readonly Recipe[] = [
  ...NOTIFICATIONS,
  ...SOCIAL,
  ...MULTIPLAYER,
  ...CHAT,
  ...LOBBY,
  ...VOICE,
];
