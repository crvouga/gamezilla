import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { MatchmakingDevice } from '@pkgs/matchmaking-root-shared-ts/device';
import type { CurrentSearch } from '@pkgs/matchmaking-root-shared-ts/identity';
import type { Matchmaking } from '@pkgs/matchmaking-root-shared-ts/matchmaking';

function transport() {
  const pending: ((value: CurrentSearch | null) => void)[] = [];
  const port: Pick<
    Matchmaking,
    'join' | 'leave' | 'updateFormulas' | 'current'
  > = {
    join: async () => {
      throw new Error('unexpected begin');
    },
    leave: async () => {
      throw new Error('unexpected stop');
    },
    updateFormulas: async () => {
      throw new Error('unexpected change');
    },
    current: () => new Promise((resolve) => pending.push(resolve)),
  };
  return {
    pending,
    device: new MatchmakingDevice('alice', { matchmaking: () => port }),
  };
}

const waiting: CurrentSearch = {
  participantId: '["alice","begin-1"]',
  joinedAtMs: 0,
  observedAtMs: 0,
  formulas: [],
  result: { status: 'waiting', data: {}, metadata: null },
};

test('a response arriving after connection loss cannot change the offline view', async () => {
  const { device, pending } = transport();
  const read = device.refresh();
  await device.setConnected(false);
  present(pending[0], 'pending[0]')(waiting);
  await read;
  expect(device.view()).toBeNull();
});

test('an older response cannot overwrite a newer accepted view', async () => {
  const { device, pending } = transport();
  const earlier = device.refresh();
  const newer = device.refresh();
  present(pending[1], 'pending[1]')(null);
  await newer;
  present(pending[0], 'pending[0]')(waiting);
  await earlier;
  expect(device.view()).toBeNull();
});
