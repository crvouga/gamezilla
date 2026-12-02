import { describe, expect, test } from 'bun:test';
import { playAudioOrIgnoreAutoplayBlock } from '@pkgs/sounds-shared-ts/safe-audio-play';

const blocked = Object.assign(new Error('blocked'), {
  name: 'NotAllowedError',
});

async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
}

function watchUnhandled(): {
  readonly reasons: unknown[];
  readonly stop: () => void;
} {
  const reasons: unknown[] = [];
  const remember = (reason: unknown): void => {
    reasons.push(reason);
  };
  process.on('unhandledRejection', remember);
  return { reasons, stop: () => process.off('unhandledRejection', remember) };
}

async function playRejecting(reason: unknown): Promise<{
  readonly blockedCalls: number;
  readonly unhandled: readonly unknown[];
}> {
  const watch = watchUnhandled();
  let blockedCalls = 0;
  playAudioOrIgnoreAutoplayBlock(
    () => Promise.reject(reason),
    () => {
      blockedCalls += 1;
    }
  );
  await settle();
  watch.stop();
  return { blockedCalls, unhandled: watch.reasons };
}

function playThrowing(thrown: unknown): number {
  let blockedCalls = 0;
  playAudioOrIgnoreAutoplayBlock(
    () => {
      throw thrown;
    },
    () => {
      blockedCalls += 1;
    }
  );
  return blockedCalls;
}

describe('a sound that is refused after it starts', () => {
  test('tells the caller it was blocked when the page is not yet allowed to play', async () => {
    const played = await playRejecting(blocked);
    expect(played.blockedCalls).toBe(1);
    expect(played.unhandled).toEqual([]);
  });

  test('is dropped quietly for any other reason, never an unhandled rejection', async () => {
    const played = await playRejecting(new Error('remote audio refused'));
    expect(played.blockedCalls).toBe(0);
    expect(played.unhandled).toEqual([]);
  });
});

describe('a sound that fails as it starts', () => {
  test('tells the caller it was blocked and does not throw', () => {
    expect(playThrowing(blocked)).toBe(1);
  });

  test('is dropped without telling the caller when its native player was released', () => {
    const released = new Error('Unable to find the native shared object');
    expect(playThrowing(released)).toBe(0);
  });

  test('is still thrown when it is something unexpected', () => {
    expect(() => playThrowing(new Error('bug'))).toThrow('bug');
  });

  test('plays once when it works', async () => {
    let plays = 0;
    playAudioOrIgnoreAutoplayBlock(() => {
      plays += 1;
    });
    await settle();
    expect(plays).toBe(1);
  });
});
