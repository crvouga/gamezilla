import { writtenText } from '@libs/moderation-shared-ts/user-written';
import { serializeDefaultAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import type { RecommendedSpace } from '@libs/spaces-shared-ts/recommended-spaces-query';
import { resolveParticipantColor } from '@pkgs/collab-root-shared-ts/participant-color';
import type { SpaceCardData } from './space-card-view';
import type { SpaceHomeGame } from './space-home-screen-view';
import type { SpaceMemberRow } from './space-member-roster-view';
import type { SpacePerson } from './space-person-view';
import type { SpacePresenceFace } from './space-presence-strip-view';

function person(
  suffix: string,
  name: string,
  options: { readonly bot?: boolean; readonly synced?: boolean } = {}
): SpacePerson {
  const id = `5a1e0000-0000-4000-8000-0000000000${suffix}`;
  return {
    id,
    name,
    avatarConfig:
      options.synced === false ? null : serializeDefaultAvatarConfig(id),
    bot: options.bot ?? false,
  };
}

export const AVERY = person('01', 'avery');
export const JORDAN = person('02', 'jordan_plays');
export const MORGAN = person('03', 'morgan');
export const ROBIN = person('04', 'robin_42');
export const SAM = person('05', 'sam');
export const PLAYBOT = person('06', 'helper_bot', { bot: true });
export const UNSYNCED = person('07', '', { synced: false });
export const LONG_NAME = person('08', 'a_really_long_username_that_goes');

export const CASEY = person('09', 'casey');
export const RILEY = person('10', 'riley.k');
export const TAYLOR = person('11', 'taylor_moves');

export const GUESTS: readonly SpacePerson[] = [JORDAN, MORGAN, ROBIN, SAM];

function space(
  suffix: string,
  host: SpacePerson,
  fields: Partial<SpaceCardData> = {}
): SpaceCardData {
  return {
    spaceId: `5bace000-0000-4000-8000-0000000000${suffix}`,
    title: `${host.name}’s space`,
    host,
    hostUsername: host.name,
    badge: 'live',
    active: false,
    hostedByViewer: host === AVERY,
    hostHere: true,
    guests: [],
    ...fields,
  };
}

export const HOSTED_SPACE = space('01', AVERY, {
  title: 'Friday game night',
  badge: 'current',
  active: true,
  guests: [JORDAN, MORGAN],
});

export const FRIEND_SPACE = space('02', ROBIN);

export const JOINED_SPACE = space('03', SAM, {
  guests: [AVERY, JORDAN, MORGAN, ROBIN, PLAYBOT, LONG_NAME, UNSYNCED],
  viewerId: AVERY.id,
});

export const LONG_SPACE = space('04', LONG_NAME, {
  title:
    'The extremely long and very descriptive name of a space about board games',
  guests: [LONG_NAME, JORDAN],
});

export const SECOND_HOSTED_SPACE = space('05', AVERY, {
  title: 'Sunday puzzle club',
  guests: [ROBIN],
});

export const SPACES: readonly SpaceCardData[] = [
  HOSTED_SPACE,
  FRIEND_SPACE,
  JOINED_SPACE,
];

export const CHESS_NIGHT_SPACE = space('06', JORDAN, {
  title: 'Friday chess',
  guests: [ROBIN, CASEY],
});

export const QUICK_GAME_SPACE = space('07', SAM, {
  title: 'Quick connect four',
  guests: [MORGAN, RILEY, TAYLOR, PLAYBOT],
});

export const WORD_GAME_SPACE = space('08', MORGAN, {
  title: 'Word tiles after work',
  guests: [CASEY],
});

export const STOPPED_SPACES: readonly SpaceCardData[] = [
  space('09', AVERY, { title: 'Last Friday’s game night', badge: 'none' }),
  space('10', AVERY, { title: 'Chess with Robin', badge: 'none' }),
];

function recommended(
  suffix: string,
  host: SpacePerson,
  fields: {
    readonly title: string;
    readonly reason: RecommendedSpace['reason'];
    readonly friendsInsideCount?: number;
    readonly hostLocationLabel?: string;
    readonly hostless?: boolean;
  }
): RecommendedSpace {
  return {
    spaceId: `5bace000-0000-4000-8000-0000000001${suffix}`,
    hostId: host.id,
    hostUsername: writtenText('username', fields.hostless ? '' : host.name),
    hostAvatarConfig: host.avatarConfig,
    participantCount: 3,
    friendsInsideCount: fields.friendsInsideCount ?? 0,
    title: writtenText('spaceTitle', fields.title),
    reason: fields.reason,
    hostLocationLabel: writtenText('placeName', fields.hostLocationLabel),
    score: 1,
  };
}

export const RECOMMENDED_SPACES: readonly RecommendedSpace[] = [
  recommended('01', CASEY, {
    title: 'Casey’s chess club',
    reason: 'friends_inside',
    friendsInsideCount: 2,
  }),
  recommended('02', RILEY, {
    title: 'Hearts on Thursdays',
    reason: 'hosted_by_friend',
  }),
  recommended('03', TAYLOR, {
    title: 'Light Cycles lunch break',
    reason: 'nearby_host',
    hostLocationLabel: 'Austin, TX',
  }),
  recommended('04', LONG_NAME, {
    title:
      'An evening of word tiles, numberlink and anything else people bring along',
    reason: 'active_now',
  }),
  recommended('05', MORGAN, {
    title: 'Open table',
    reason: 'active_now',
    hostless: true,
  }),
];

export const LOBBY_SPACES: readonly SpaceCardData[] = [
  { ...HOSTED_SPACE, guests: [JORDAN, MORGAN, ROBIN] },
  { ...SECOND_HOSTED_SPACE, guests: [ROBIN, CASEY] },
  CHESS_NIGHT_SPACE,
  QUICK_GAME_SPACE,
  WORD_GAME_SPACE,
  FRIEND_SPACE,
];

export function faces(people: readonly SpacePerson[]): SpacePresenceFace[] {
  return people.map((p, index) => ({
    actor: { id: p.id, clientId: `client-${String(index + 1)}` },
    person: p,
    color: resolveParticipantColor(p.id),
  }));
}

export const MEMBERS: readonly SpaceMemberRow[] = faces([
  AVERY,
  JORDAN,
  MORGAN,
  PLAYBOT,
]).map((face, index) => ({
  ...face,
  isYou: index === 0,
  devices: {
    count: 1,
    here: index === 0,
    controller: index === 0 ? 'here' : 'other',
  },
  idle: index === 2,
  isHost: index === 0,
}));

export const GAMES: readonly SpaceHomeGame[] = [
  {
    id: 'example-board',
    title: 'Chess',
    players: 2,
    bots: true,
    motif: 'checkered',
    actions: [
      { kind: 'puzzles', screen: 'puzzle', featured: true },
      { kind: 'matchmaking', screen: 'matchmaking', featured: true },
      { kind: 'vs-bot', screen: 'vs-bot' },
    ],
  },
  {
    id: 'example-cards',
    title: 'Hearts',
    players: 4,
    bots: true,
    motif: 'cards',
    actions: [
      { kind: 'vs-human', screen: 'vs-human' },
      { kind: 'vs-bot', screen: 'vs-bot' },
    ],
  },
  {
    id: 'example-race',
    title: 'Light Cycles',
    players: 4,
    bots: true,
    motif: 'trails',
    actions: [{ kind: 'matchmaking', screen: 'matchmaking', featured: true }],
  },
  {
    id: 'example-puzzle',
    title: 'Numberlink',
    players: 1,
    bots: false,
    motif: 'paths',
    actions: [
      { kind: 'puzzle-packs', screen: 'puzzle-library', featured: true },
    ],
  },
];
