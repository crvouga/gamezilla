import type {
  SpaceGameAction,
  SpacePerson,
  SpacePhase,
  SpaceViewerCan,
} from './space-types';

export type SpacePersonActionId =
  | 'readyUp'
  | 'notReady'
  | 'muteMic'
  | 'mute'
  | 'seeMyDetails'
  | 'leaveSeat'
  | 'sendMessage'
  | 'seeDetails'
  | 'makeHost'
  | 'removeFromSpace'
  | 'changeDifficulty'
  | 'swapForPerson'
  | 'removeBot'
  | 'removeSeat'
  | 'inviteFriend'
  | 'addBot';

export type SpacePersonCapability =
  | 'makeHost'
  | 'mute'
  | 'muteMic'
  | 'sendMessage';

export const SPACE_PERSON_CAPABILITIES: readonly SpacePersonCapability[] = [
  'makeHost',
  'mute',
  'muteMic',
  'sendMessage',
];

export type SpacePersonActionEntry =
  | {
      source: 'space';
      id: SpacePersonActionId;
      destructive: boolean;
      on?: boolean | undefined;
    }
  | { source: 'game'; action: SpaceGameAction; destructive: boolean };

export type SpacePersonActionsInput = {
  pressed: SpacePerson;
  can: SpaceViewerCan;
  phase: SpacePhase;
  game?: readonly SpaceGameAction[] | undefined;
  capabilities?: readonly SpacePersonCapability[] | undefined;
};

const DESTRUCTIVE: ReadonlySet<SpacePersonActionId> =
  new Set<SpacePersonActionId>([
    'leaveSeat',
    'removeFromSpace',
    'removeBot',
    'removeSeat',
  ]);

const OPTIONAL: ReadonlySet<SpacePersonActionId> = new Set<SpacePersonActionId>(
  SPACE_PERSON_CAPABILITIES
);

function available(
  id: SpacePersonActionId,
  capabilities: readonly SpacePersonCapability[]
): boolean {
  return (
    !OPTIONAL.has(id) || capabilities.some((capability) => capability === id)
  );
}

function own(input: SpacePersonActionsInput): SpacePersonActionId[] {
  const ids: SpacePersonActionId[] = [];
  if (input.phase === 'settingUp' && !input.can.setUpGame) {
    ids.push(input.pressed.status === 'ready' ? 'notReady' : 'readyUp');
  }
  ids.push('muteMic', 'seeMyDetails');
  if (input.phase !== 'choosing') ids.push('leaveSeat');
  return ids;
}

function anyone(input: SpacePersonActionsInput): SpacePersonActionId[] {
  const kind = input.pressed.kind;
  if (kind === 'openSeat') return ['inviteFriend'];
  if (kind === 'bot' || kind === 'remote') return ['seeDetails'];
  return ['sendMessage', 'mute', 'seeDetails'];
}

function permitted(input: SpacePersonActionsInput): SpacePersonActionId[] {
  if (input.pressed.you === true) return [];
  const kind = input.pressed.kind;
  if (kind === 'remote') return [];
  if (kind === 'openSeat')
    return input.can.setUpGame ? ['addBot', 'removeSeat'] : [];
  if (kind === 'bot')
    return input.can.setUpGame
      ? ['changeDifficulty', 'swapForPerson', 'removeBot', 'removeSeat']
      : [];
  return input.can.managePeople ? ['makeHost', 'removeFromSpace'] : [];
}

function spaceEntry(
  id: SpacePersonActionId,
  pressed: SpacePerson
): SpacePersonActionEntry {
  const toggle = id === 'mute' || id === 'muteMic';
  return {
    source: 'space',
    id,
    destructive: DESTRUCTIVE.has(id),
    on: toggle ? pressed.muted === true : undefined,
  };
}

export function spacePersonActions(
  input: SpacePersonActionsInput
): readonly SpacePersonActionEntry[] {
  const game: SpacePersonActionEntry[] = (input.game ?? []).map((action) => ({
    source: 'game',
    action,
    destructive: action.tone === 'destructive',
  }));
  const capabilities = input.capabilities ?? [];
  const ids = (
    input.pressed.you === true
      ? own(input)
      : [...anyone(input), ...permitted(input)]
  ).filter((id) => available(id, capabilities));
  const all = [...game, ...ids.map((id) => spaceEntry(id, input.pressed))];
  return [
    ...all.filter((entry) => !entry.destructive),
    ...all.filter((entry) => entry.destructive),
  ];
}
