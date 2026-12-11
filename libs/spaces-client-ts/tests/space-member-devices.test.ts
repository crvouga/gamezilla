import { expect, test } from 'bun:test';
import { memberDevices } from '@libs/spaces-client-ts/space-member-devices';

const roster = [
  { id: 'host', clientId: 'phone' },
  { id: 'host', clientId: 'desktop' },
  { id: 'host', clientId: 'phone' },
  { id: 'host', clientId: 'lobby:desktop' },
  { id: 'host', clientId: 'away:tablet' },
  { id: 'guest', clientId: 'tablet' },
];

test('People counts unique viewing devices and finds this device regardless of roster order', () => {
  const lookup = memberDevices(
    roster,
    {
      host: { clientId: 'phone', token: 'private' },
      guest: { clientId: 'tablet', token: 'private' },
    },
    'host',
    'desktop'
  );
  expect(lookup('host')).toEqual({ count: 2, here: true, controller: 'other' });
  expect(lookup('guest')).toEqual({
    count: 1,
    here: false,
    controller: 'other',
  });
});

test('a disconnect does not promote a mirror and a handoff does not add a device', () => {
  const remaining = roster.filter((actor) => actor.clientId !== 'phone');
  const lookup = (clientId: string) =>
    memberDevices(
      remaining,
      { host: { clientId, token: 'private' } },
      'host',
      'desktop'
    )('host');
  expect(lookup('phone')).toEqual({
    count: 1,
    here: true,
    controller: 'absent',
  });
  expect(lookup('desktop')).toEqual({
    count: 1,
    here: true,
    controller: 'here',
  });
});
