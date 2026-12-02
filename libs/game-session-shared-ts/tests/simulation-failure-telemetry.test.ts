import { afterEach, expect, test } from 'bun:test';
import { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';
import {
  SimulationFailure,
  type SimulationReproduction,
} from '@libs/game-simulation-shared-ts/simulation-failure';
import { context, propagation, trace } from '@opentelemetry/api';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { createWorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import { recordStructuredLog } from '@pkgs/observability-root-shared-ts/log';
import { spansFromDocument } from '@pkgs/observability-root-shared-ts/normalize';
import type { SimulationStep } from '@pkgs/turn-game-shared-ts/simulation';
import { type RaceState, simulationOptions } from './reference-simulation';
import { parseSavedReproduction } from './saved-simulation-reproduction';

afterEach(() => {
  trace.disable();
  context.disable();
  propagation.disable();
});

const failingStep: SimulationStep<unknown, unknown> = (
  _state,
  inputs,
  step
) => {
  throw new Error(
    `literal-race-failure:${step.tick}:${String(inputs[0]?.value)}:${step.random()}`
  );
};

function queueFailure(count: number): SimulationFailure<unknown, unknown> {
  const initial: RaceState = { distance: 0, luck: 0, inputs: [] };
  const simulation = new FixedStepSimulation<unknown, unknown>(
    initial,
    failingStep,
    { ...simulationOptions, maxQueuedInputs: 256 }
  );
  for (let index = 0; index < count; index++) {
    expect(
      simulation.enqueue({
        playerId: 'first',
        sequence: count === 1 ? 1 : 2 ** 52 + index,
        tick: 1,
        value: 4,
      }).accepted
    ).toBe(true);
  }
  let failure: unknown;
  try {
    simulation.advanceTicks(1);
  } catch (error) {
    failure = error;
  }
  if (!(failure instanceof SimulationFailure))
    throw new Error('No failure captured');
  return failure;
}

function requestBytes(body: RequestInit['body']): BufferSource {
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return body;
  throw new Error('telemetry batch body is not binary');
}

async function exportRuntimeError(
  failure: SimulationFailure<unknown, unknown>
) {
  const time = createHarnessClock();
  const batches: unknown[] = [];
  const runtime = createWorkerTelemetry({
    serviceName: 'race',
    serviceVersion: '1',
    environment: 'test',
    buildSha: 'abc',
    timers: time.timers,
    otlpUrl: 'https://collector.example/v1/traces',
    http: {
      fetch: async (_input, init) => {
        batches.push(
          JSON.parse(new TextDecoder().decode(requestBytes(init?.body)))
        );
        return Response.json({});
      },
    },
  });
  try {
    recordStructuredLog({
      severity: 'error',
      message: 'simulation stopped',
      loggerName: 'race',
      context: { error: failure },
    });
    await runtime.forceFlush();
    const recorded = batches
      .flatMap(spansFromDocument)
      .find((span) => span.name === 'runtime.error');
    return { batches, recorded };
  } finally {
    await runtime.shutdown();
  }
}

function expectReplayableFailure(
  saved: SimulationReproduction<unknown, unknown>,
  failure: SimulationFailure<unknown, unknown>
): void {
  const replay = new FixedStepSimulation(
    saved.before.state,
    failingStep,
    saved.options
  );
  replay.restore(saved.before);
  for (const entry of saved.inputs)
    expect(replay.enqueue(entry).accepted).toBe(true);
  if (!(failure.cause instanceof Error))
    throw new Error('simulation failure cause is not an Error');
  expect(() => replay.advanceTicks(1)).toThrow(failure.cause.message);
}

test.each([1, 256])(
  'an exported root error retains a replayable failure with %i queued inputs',
  async (count) => {
    // regression: simulation-failure-reproduction-lost-in-telemetry
    const failure = queueFailure(count);
    expect(JSON.stringify(failure)).not.toContain('reproduction');
    const { batches, recorded } = await exportRuntimeError(failure);
    expect(batches).toHaveLength(1);
    expect(recorded?.status).toBe('error');
    expect(recorded?.attributes['app.error.reproduction.status']).toBe(
      'available'
    );
    expect(recorded?.attributes['app.error.reproduction.format']).toBe(
      'simulation-step.v1'
    );
    const encoded = recorded?.attributes['app.error.reproduction'];
    expect(typeof encoded).toBe('string');
    if (typeof encoded !== 'string')
      throw new Error('reproduction attribute is not text');
    if (count === 256)
      expect(new TextEncoder().encode(encoded).byteLength).toBeGreaterThan(
        16_384
      );
    const saved = parseSavedReproduction(encoded);
    expect(saved).toEqual(failure.reproduction);
    expectReplayableFailure(saved, failure);
  }
);
