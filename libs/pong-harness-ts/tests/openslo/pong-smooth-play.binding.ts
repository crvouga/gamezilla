import {
  measurePongFrames,
  pongFrameSystem,
} from '@libs/pong-harness-ts/pong-frame-probe';
import {
  PONG_FRAME_PROFILES,
  PONG_FRAME_SEEDS,
} from '@libs/pong-harness-ts/pong-frame-profiles';
import type { PongFrameEvidence } from '@libs/pong-harness-ts/pong-frame-report';
import type { Measurement } from '@pkgs/openslo-shared-ts/evaluate';
import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';

function playOnce<T>(make: () => T): () => T {
  let made: { readonly value: T } | undefined;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

const play = playOnce(async (): Promise<readonly PongFrameEvidence[]> => {
  const evidence: PongFrameEvidence[] = [];
  for (const args of Object.values(PONG_FRAME_PROFILES))
    for (const seed of PONG_FRAME_SEEDS) {
      await using run = await pongFrameSystem.run({ seed, args });
      const report = await run.read(measurePongFrames);
      if (report.errors > 0)
        throw new Error(`Pong presentation failed ${report.errors} times`);
      evidence.push(report.evidence);
    }
  return evidence;
});

function measure(
  pick: (evidence: PongFrameEvidence) => PongFrameEvidence['ballPace'],
  scale = 1
) {
  return async (): Promise<Measurement> => ({
    kind: 'samples',
    samples: (await play())
      .flatMap(pick)
      .map((one) => ({ atMs: one.atMs, value: one.value * scale })),
  });
}

const SECONDS = 1 / 1000;

bindObjectives({
  spec: 'pong-smooth-play',
  timeoutMs: 120_000,
  measure: {
    'pong-ball-pace': measure((evidence) => evidence.ballPace),
    'pong-bounce-contact': measure((evidence) => evidence.bounceContact),
    'pong-paddle-response-time': measure(
      (evidence) => evidence.paddleResponseMs,
      SECONDS
    ),
    'pong-paddle-pace': measure((evidence) => evidence.paddlePace),
    'pong-court-age': measure((evidence) => evidence.courtAgeMs, SECONDS),
  },
});
