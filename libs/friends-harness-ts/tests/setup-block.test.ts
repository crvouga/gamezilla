import { expect, mock, test } from 'bun:test';
import {
  type BlockSteps,
  runBlock,
} from '@libs/friends-harness-ts/setup-block';
import type { DeviceMutations } from '@libs/harness-ts/webview-mutations';

const BLOCK_ID = 'abcddcba-0000-4000-8000-000000000001';
const POLL_ATTEMPTS = 5;

const pollAttempts: BlockSteps['pollVerdict'] = async (probe, description) => {
  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
    const verdict = await probe();
    if (verdict !== null) return verdict;
  }
  throw new Error(`no verdict for ${description}`);
};

function browserBlocker(mutations: DeviceMutations): BlockSteps {
  return {
    accountOf: async () => 'carol-account',
    ensureActor: async () => {},
    deviceOf: () => mutations,
    newBlockId: () => BLOCK_ID,
    sendInProcess: async () => {
      throw new Error(
        'the launched device should block, not the in-process app'
      );
    },
    pollVerdict: pollAttempts,
  };
}

// regression: block-from-launched-device
test("Bob blocks Carol from his launched device before claiming Alice's open side", async () => {
  const send = mock<DeviceMutations['send']>(async () => 'bob-ticket');
  const verdict = mock<DeviceMutations['verdict']>()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ result: { ok: true, mutationId: 'block' } });
  await runBlock(browserBlocker({ send, verdict }), 'bob', 'carol');
  expect(send.mock.calls).toEqual([
    [
      'blockUser',
      {
        userId: 'carol-account',
        blockId: 'abcddcba-0000-4000-8000-000000000001',
      },
    ],
  ]);
  expect(verdict.mock.calls).toEqual([['bob-ticket'], ['bob-ticket']]);
});

test("a refused block on Bob's device fails the precondition", async () => {
  const failure = { rule: 'friends', code: 'refused', message: 'refused' };
  const device = browserBlocker({
    send: async () => 'bob-ticket',
    verdict: async () => ({ result: { ok: false, failures: [failure] } }),
  });
  await expect(runBlock(device, 'bob', 'carol')).rejects.toThrow(
    'bob could not block carol'
  );
});
