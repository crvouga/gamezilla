import type { Recipe } from './kit';
import { bars, bells, click, key, recipe, softs, swish } from './kit';

const NOTIFICATIONS: readonly Recipe[] = [
  recipe('notifications.notification', 'message', 'A new notification', [
    ...bells(['A5', 'D6'], 110, 260),
  ]),
  recipe(
    'notifications.notificationUrgent',
    'message',
    'A notification that needs attention now',
    [...bells(['D6', 'A5', 'D6', 'A5'], 140, 220)]
  ),
  recipe('notifications.mention', 'message', 'Someone mentioned you', [
    ...bells(['B5', 'E6'], 90, 240),
  ]),
  recipe('notifications.reminder', 'message', 'A reminder is due', [
    ...bells(['A5'], 0, 320),
    ...bells(['A5'], 0, 320, { startMs: 220, gain: 0.7 }),
  ]),
  recipe('notifications.achievement', 'reward', 'An achievement is earned', [
    ...bars(['D5', 'F#5', 'A5'], 80, 180),
    ...bells(['D6'], 0, 500, { startMs: 250 }),
  ]),
  recipe('notifications.reward', 'reward', 'A reward is granted', [
    ...bells(['A5', 'D6', 'F#6'], 95, 300),
    ...bars(['D5'], 0, 200, { gain: 0.6 }),
  ]),
  recipe('notifications.badgeUnlocked', 'reward', 'A badge is unlocked', [
    ...bells(['D5', 'A5', 'D6', 'F#6'], 90, 350),
  ]),
  recipe('notifications.streak', 'reward', 'A streak continues', [
    ...bars(['D5', 'E5', 'F#5', 'A5'], 65, 140),
    ...bells(['D6'], 0, 360, { startMs: 260, gain: 0.6 }),
  ]),
  recipe('notifications.milestone', 'reward', 'A milestone is reached', [
    ...bars(['D5', 'A5'], 100, 200),
    ...bells(['D6', 'F#6', 'A6'], 110, 380, { startMs: 200 }),
  ]),
  recipe('notifications.levelUp', 'reward', 'A level is gained', [
    ...bars(['D5', 'E5', 'F#5', 'A5', 'D6'], 75, 180),
    ...bells(['D6', 'A6'], 100, 520, { startMs: 400 }),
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
  recipe(
    'social.friendRequestDeclined',
    'message',
    'A friend request is declined',
    [...softs(['A4', 'E4'], 110, 200)]
  ),
  recipe('social.friendOnline', 'message', 'A friend comes online', [
    ...bells(['A5', 'D6'], 80, 200, { gain: 0.7 }),
  ]),
  recipe('social.friendOffline', 'message', 'A friend goes offline', [
    ...softs(['D5', 'A4'], 90, 180, { gain: 0.7 }),
  ]),
  recipe('social.directMessage', 'message', 'A direct message arrives', [
    ...bars(['E5', 'A5'], 60, 120),
  ]),
  recipe('social.typingTick', 'touch', 'Someone is typing', [
    click(4400, 0, 0.7),
    key(300, 20, 0, 0.5),
    ...bars(['E5'], 0, 40, { gain: 0.45, brightness: 0.4 }),
  ]),
  recipe('social.partyInvite', 'message', 'A party invitation arrives', [
    ...bells(['D5', 'F#5', 'A5'], 90, 240),
  ]),
  recipe('social.roomInvite', 'message', 'A room invitation arrives', [
    ...bells(['F#5', 'A5'], 90, 200),
  ]),
  recipe('social.roomJoined', 'message', 'You joined a room', [
    swish(2000, 160, 50, { gain: 0.4 }),
    ...bars(['D5', 'A5'], 70, 150, { startMs: 30 }),
  ]),
  recipe('social.roomLeft', 'message', 'You left a room', [
    ...softs(['A4', 'D4'], 110, 200),
  ]),
  recipe('social.playerJoined', 'message', 'A player joined', [
    ...bars(['A5'], 0, 130),
    click(3400, 0, 0.3),
  ]),
  recipe('social.playerLeft', 'message', 'A player left', [
    ...softs(['E5'], 0, 110),
  ]),
  recipe('social.userBlocked', 'message', 'A person is blocked', [
    key(110, 90),
    ...softs(['D4'], 0, 200, { gain: 0.8 }),
  ]),
];

const MULTIPLAYER: readonly Recipe[] = [
  recipe('multiplayer.matchmakingFound', 'message', 'An opponent was found', [
    ...bars(['D5', 'F#5', 'A5'], 80, 170),
    ...bells(['D6'], 0, 450, { startMs: 260 }),
  ]),
  recipe(
    'multiplayer.matchmakingCancelled',
    'control',
    'Searching was cancelled',
    [...softs(['A4', 'E4'], 50, 90)]
  ),
  recipe(
    'multiplayer.matchmakingFailed',
    'feedback',
    'No opponent could be found',
    [key(120, 70, 0, 0.7), ...softs(['F#4', 'D4'], 80, 160)]
  ),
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
    'multiplayer.reconnecting',
    'control',
    'The connection is being restored',
    [...softs(['E5'], 0, 80, { gain: 0.7 })]
  ),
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
  recipe('multiplayer.hostChanged', 'message', 'A new host took over', [
    ...bars(['D5', 'E5', 'A5'], 80, 140),
  ]),
];

const CHAT: readonly Recipe[] = [
  recipe('chat.send', 'touch', 'A message is sent', [
    key(220, 40),
    ...bars(['E5'], 0, 55, { startMs: 4, gain: 0.7 }),
  ]),
  recipe('chat.receive', 'message', 'A message arrives', [
    ...bars(['A5'], 0, 120),
    click(3600, 0, 0.3),
  ]),
  recipe('chat.reaction', 'touch', 'A reaction lands', [
    ...bells(['E6'], 0, 60, { gain: 0.6 }),
    click(5000, 0, 0.4),
  ]),
  recipe('chat.mention', 'message', 'You are mentioned in a chat', [
    ...bells(['B5', 'E6'], 90, 240),
  ]),
  recipe('chat.unread', 'control', 'Unread messages are waiting', [
    ...bars(['A5'], 0, 100, { brightness: 0.6 }),
  ]),
  recipe('chat.threadReply', 'message', 'A reply lands in a thread', [
    ...bars(['D5', 'F#5'], 70, 160),
  ]),
  recipe('chat.messageDeleted', 'control', 'A message is removed', [
    ...softs(['A4'], 0, 90),
    click(2400, 0, 0.3),
  ]),
];

const LOBBY: readonly Recipe[] = [
  recipe('lobby.ready', 'control', 'A player is ready', [
    ...bars(['A5', 'D6'], 55, 100),
  ]),
  recipe('lobby.unready', 'control', 'A player is no longer ready', [
    ...softs(['D5', 'A4'], 55, 100),
  ]),
  recipe('lobby.hostChanged', 'message', 'The lobby host changed', [
    ...bars(['D5', 'A5'], 80, 140),
  ]),
  recipe('lobby.teamSwitched', 'control', 'A player changed teams', [
    key(190, 50),
    ...bars(['E5'], 0, 90, { startMs: 4, gain: 0.7 }),
  ]),
  recipe('lobby.slotFilled', 'control', 'A seat is taken', [
    ...bars(['A5'], 0, 90),
  ]),
  recipe('lobby.slotEmptied', 'control', 'A seat is free', [
    ...softs(['E5'], 0, 90),
  ]),
  recipe('lobby.inviteAccepted', 'message', 'An invitation was accepted', [
    ...bars(['D5', 'F#5', 'A5'], 70, 150),
  ]),
  recipe('lobby.settingsChanged', 'control', 'Lobby settings changed', [
    ...bars(['E5'], 0, 80),
    click(3600, 0, 0.4),
  ]),
  recipe('lobby.lobbyCountdownStart', 'control', 'The lobby countdown begins', [
    ...bars(['A5', 'A5'], 130, 70),
  ]),
];

const VOICE: readonly Recipe[] = [
  recipe('voice.micEnabled', 'control', 'The microphone is on', [
    ...bars(['D5', 'A5'], 60, 100),
  ]),
  recipe('voice.micMuted', 'control', 'The microphone is muted', [
    ...softs(['A4', 'D4'], 60, 100),
  ]),
  recipe('voice.speakerEnabled', 'control', 'The speaker is on', [
    ...bars(['E5', 'A5'], 60, 100),
  ]),
  recipe('voice.speakerMuted', 'control', 'The speaker is muted', [
    ...softs(['A4', 'E4'], 60, 100),
  ]),
  recipe('voice.voiceConnected', 'message', 'Voice chat connected', [
    ...bars(['D5', 'F#5', 'A5'], 70, 140),
  ]),
  recipe('voice.voiceDisconnected', 'message', 'Voice chat disconnected', [
    ...softs(['A4', 'F#4', 'D4'], 80, 150),
  ]),
  recipe('voice.pushToTalkOn', 'touch', 'Push to talk begins', [
    click(4400),
    ...bars(['E5'], 0, 50, { startMs: 3, gain: 0.5 }),
  ]),
  recipe('voice.pushToTalkOff', 'touch', 'Push to talk ends', [
    click(3200),
    ...softs(['A4'], 0, 50, { startMs: 3, gain: 0.5 }),
  ]),
];

export const MESSAGE_RECIPES: readonly Recipe[] = [
  ...NOTIFICATIONS,
  ...SOCIAL,
  ...MULTIPLAYER,
  ...CHAT,
  ...LOBBY,
  ...VOICE,
];
