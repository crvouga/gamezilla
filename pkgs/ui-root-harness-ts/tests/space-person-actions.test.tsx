import { describe, expect, test } from 'bun:test';
import {
  SPACE_PERSON_CAPABILITIES,
  type SpacePersonActionEntry,
  type SpacePersonActionsInput,
  spacePersonActions as spacePersonActionsBare,
} from '@pkgs/space-ui-client-ts/space-person-actions';
import {
  action,
  BOT,
  GUEST,
  HOST_CAN,
  ME,
  OTHER,
  SEAT,
} from './space-test-fixtures';

function spacePersonActions(
  input: SpacePersonActionsInput
): readonly SpacePersonActionEntry[] {
  return spacePersonActionsBare({
    capabilities: SPACE_PERSON_CAPABILITIES,
    ...input,
  });
}

function ids(entries: readonly SpacePersonActionEntry[]): string[] {
  return entries.map((entry) =>
    entry.source === 'game' ? `game:${entry.action.id}` : entry.id
  );
}

function hoistedAGuestSeesOnlyWhatAnyoneMay() {
  expect(
    ids(spacePersonActions({ pressed: OTHER, can: GUEST, phase: 'inGame' }))
  ).toEqual(['sendMessage', 'mute', 'seeDetails']);
}

function hoistedTheHostAlsoGetsHostOnlyActions() {
  expect(
    ids(spacePersonActions({ pressed: OTHER, can: HOST_CAN, phase: 'inGame' }))
  ).toEqual([
    'sendMessage',
    'mute',
    'seeDetails',
    'makeHost',
    'removeFromSpace',
  ]);
  expect(
    ids(spacePersonActions({ pressed: BOT, can: HOST_CAN, phase: 'settingUp' }))
  ).toEqual([
    'seeDetails',
    'changeDifficulty',
    'swapForPerson',
    'removeBot',
    'removeSeat',
  ]);
  expect(
    ids(
      spacePersonActions({
        pressed: SEAT,
        can: HOST_CAN,
        phase: 'settingUp',
      })
    )
  ).toEqual(['inviteFriend', 'addBot', 'removeSeat']);
  expect(
    ids(
      spacePersonActions({
        pressed: SEAT,
        can: GUEST,
        phase: 'settingUp',
      })
    )
  ).toEqual(['inviteFriend']);
}

function hoistedYourselfReadyUpOnlyWhileSettingUp() {
  expect(
    ids(spacePersonActions({ pressed: ME, can: GUEST, phase: 'settingUp' }))
  ).toEqual(['readyUp', 'muteMic', 'seeMyDetails', 'leaveSeat']);
  expect(
    ids(
      spacePersonActions({
        pressed: { ...ME, status: 'ready' },
        can: GUEST,
        phase: 'settingUp',
      })
    )[0]
  ).toBe('notReady');
  expect(
    ids(spacePersonActions({ pressed: ME, can: GUEST, phase: 'choosing' }))
  ).toEqual(['muteMic', 'seeMyDetails']);
}

function hoistedActionsTheProductCannotCarryOutYet() {
  expect(
    ids(
      spacePersonActionsBare({
        pressed: OTHER,
        can: HOST_CAN,
        phase: 'inGame',
      })
    )
  ).toEqual(['seeDetails', 'removeFromSpace']);
  expect(
    ids(
      spacePersonActionsBare({
        pressed: ME,
        can: GUEST,
        phase: 'choosing',
      })
    )
  ).toEqual(['seeMyDetails']);
}

function hoistedARemotePlayerGetsNoSpaceOr() {
  expect(
    ids(
      spacePersonActions({
        pressed: { id: 'far', kind: 'remote', name: 'cy' },
        can: HOST_CAN,
        phase: 'inGame',
      })
    )
  ).toEqual(['seeDetails']);
}

function hoistedAMuteToggleCarriesItsState() {
  const [mute] = spacePersonActions({
    pressed: { ...OTHER, muted: true },
    can: GUEST,
    phase: 'inGame',
  }).filter((entry) => entry.source === 'space' && entry.id === 'mute');
  expect(mute?.source === 'space' ? mute.on : undefined).toBe(true);
}

describe('spacePersonActions', () => {
  test(
    'a guest sees only what anyone may do on another person',
    hoistedAGuestSeesOnlyWhatAnyoneMay
  );

  test(
    'the host also gets host-only actions, destructive last',
    hoistedTheHostAlsoGetsHostOnlyActions
  );

  test(
    'yourself: ready up only while setting up, as the toggle of your state',
    hoistedYourselfReadyUpOnlyWhileSettingUp
  );

  test("the game's actions come first; every destructive one goes last", () => {
    const entries = spacePersonActions({
      pressed: ME,
      can: GUEST,
      phase: 'inGame',
      game: [action('offer-draw'), action('resign', 'destructive')],
    });
    expect(ids(entries)).toEqual([
      'game:offer-draw',
      'muteMic',
      'seeMyDetails',
      'game:resign',
      'leaveSeat',
    ]);
  });

  test(
    'actions the product cannot carry out yet are hidden by default',
    hoistedActionsTheProductCannotCarryOutYet
  );

  test(
    'a remote player gets no space or host actions',
    hoistedARemotePlayerGetsNoSpaceOr
  );

  test('a mute toggle carries its state', hoistedAMuteToggleCarriesItsState);
});
