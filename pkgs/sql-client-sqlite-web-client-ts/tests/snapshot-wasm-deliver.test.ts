import { expect, test } from 'bun:test';
import { deliverSnapshotStore } from '@pkgs/sql-client-sqlite-web-client-ts/spawn-sqlite-worker';
import { wasmBytesFromSnapshotMessage } from '@pkgs/sql-client-sqlite-web-shared-ts/sqlite-worker-url';

type Posted = {
  readonly message: unknown;
  readonly transfer: readonly Transferable[];
};

function recordingTarget(): {
  readonly posts: Posted[];
  readonly postMessage: (message: unknown, transfer: Transferable[]) => void;
} {
  const posts: Posted[] = [];
  return {
    posts,
    postMessage(message, transfer) {
      posts.push({ message, transfer });
    },
  };
}

test('the page sends fetched wasm bytes with the snapshot port', async () => {
  const body = new Uint8Array([1, 2, 3, 4]);
  const posted = recordingTarget();
  const channel = new MessageChannel();
  try {
    await deliverSnapshotStore(posted, channel.port2, () =>
      Promise.resolve(body.buffer)
    );
    const first = posted.posts[0];
    expect(posted.posts).toHaveLength(1);
    expect(wasmBytesFromSnapshotMessage(first?.message)).toEqual(body);
    expect(first?.transfer).toContain(channel.port2);
  } finally {
    channel.port1.close();
    channel.port2.close();
  }
});

test('a missed wasm file still delivers the snapshot port', async () => {
  const posted = recordingTarget();
  const channel = new MessageChannel();
  try {
    await deliverSnapshotStore(posted, channel.port2, () =>
      Promise.reject(new Error('missing'))
    );
    const first = posted.posts[0];
    expect(wasmBytesFromSnapshotMessage(first?.message)).toBeUndefined();
    expect(first?.transfer).toEqual([channel.port2]);
  } finally {
    channel.port1.close();
    channel.port2.close();
  }
});
