import { expect, test } from 'bun:test';
import {
  pushFrameEvidence,
  syncRequestEvidence,
  syncResponseEvidence,
} from '@apps/product-ts/browser-sync-evidence';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { encodeFrame } from '@pkgs/pubsub-websocket-shared-ts/wire';
import fc from 'fast-check';

function pushFrame(secret: string): string {
  return encodeFrame({
    op: 'msg',
    topic: 'room:space',
    data: JSON.stringify({
      pushSeq: '4',
      checkpoint: '12',
      tables: ['games'],
      rows: { games: [{ id: secret, deleted_at: null }] },
      credential: secret,
    }),
  });
}

test('sync evidence preserves query order, verdicts and row counts without values', () => {
  expect(
    syncRequestEvidence(
      '/api/query',
      JSON.stringify({
        queries: [{ name: 'games', params: { private: 'private-args' } }],
      })
    )
  ).toEqual(['games']);
  const response = syncResponseEvidence(
    '/api/query',
    JSON.stringify({
      responses: [
        {
          status: 'ok',
          checkpoint: '12',
          tables: {
            games: [
              { id: 'private-id', deleted_at: null },
              { id: 'private-old', deleted_at: 1 },
            ],
          },
        },
      ],
    })
  );
  expect(response).toEqual([
    {
      status: 'ok',
      checkpoint: '12',
      tables: { games: { total: 2, live: 1 } },
    },
  ]);
  expect(JSON.stringify(response)).not.toContain('private-');
});

test('push evidence keeps only received push metadata', async () => {
  await assertProperty(
    'safe live push evidence',
    fc.property(fc.string(), (draw) => {
      const summary = pushFrameEvidence(pushFrame(`private-${draw}`));
      expect(summary).toEqual({
        topic: 'room:space',
        pushSeq: '4',
        checkpoint: '12',
        tables: ['games'],
        rows: { games: { total: 1, live: 1 } },
      });
      expect(JSON.stringify(summary)).not.toContain('private-');
    })
  );
  expect(pushFrameEvidence(encodeFrame({ op: 'grants', topics: null }))).toBe(
    undefined
  );
  expect(pushFrameEvidence('pong')).toBeUndefined();
});
