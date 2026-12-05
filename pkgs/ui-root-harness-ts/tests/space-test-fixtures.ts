import type {
  SpaceGameAction,
  SpacePerson,
  SpaceRole,
} from '@pkgs/space-ui-client-ts/space-types';

export const GUEST: SpaceRole = 'guest';
export const HOST_ROLE: SpaceRole = 'host';
export const ME: SpacePerson = {
  id: 'me',
  kind: 'person',
  name: 'ana',
  you: true,
};
export const OTHER: SpacePerson = { id: 'bob', kind: 'person', name: 'bob' };
export const BOT: SpacePerson = { id: 'bot', kind: 'bot', name: 'Bot 1' };
export const SEAT: SpacePerson = {
  id: 'seat',
  kind: 'openSeat',
  name: 'Open seat',
};

export const action = (
  id: string,
  tone?: 'destructive',
  emphasis?: 'primary'
): SpaceGameAction => ({
  id,
  label: id,
  tone,
  emphasis,
  onPress: () => undefined,
});

export const people: readonly SpacePerson[] = [
  { ...OTHER, host: true, status: 'settingUp' },
  { ...ME, status: 'notReady', muted: true },
  BOT,
];
