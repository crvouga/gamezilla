import { afterEach, describe, expect, test } from 'bun:test';
import { context, trace } from '@opentelemetry/api';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-base';
import type { WorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import { createWorkerTelemetry } from '@pkgs/observability-root-server-ts/worker-worker';
import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';
import { ReproducibleError } from '@pkgs/observability-root-shared-ts/reproducible-error';
import { createDurableObjectAdapter } from '@pkgs/room-adapter-durable-object-server-ts/adapter';
import { observeRoomLiveError } from '@pkgs/room-adapter-durable-object-server-ts/observability';
import { roomDoKeyNs } from '@pkgs/room-adapter-durable-object-shared-ts/storage-keys';
import type { DurableObjectInstanceState } from '@pkgs/room-adapter-durable-object-shared-ts/types';
import { gameRoomModule } from '@pkgs/room-root-harness-ts/game-room';
import { fakeHibernatableSocket, type SocketClose } from './fake-socket';
import { MemoryKv } from './memory-kv';

const CONNECTION_TRACE_ID = '11111111111111111111111111111111';
const UPGRADE_TRACE_ID = '22222222222222222222222222222222';

type Scope = {
  readonly exporter: InMemorySpanExporter;
  readonly telemetry: WorkerTelemetry;
};

function createTestState(sockets: WebSocket[]): {
  readonly state: DurableObjectInstanceState;
  readonly scheduled: Promise<unknown>[];
  readonly drain: () => Promise<void>;
} {
  const scheduled: Promise<unknown>[] = [];
  return {
    state: {
      storage: new MemoryKv(),
      acceptWebSocket: () => undefined,
      getWebSockets: () => sockets,
      blockConcurrencyWhile: (fn) => fn(),
      waitUntil: (promise) => scheduled.push(promise),
    },
    scheduled,
    drain: async () => {
      await Promise.all(scheduled);
    },
  };
}

/** Owns the telemetry started by a test so the suite can shut it down afterwards. */
function telemetryScope() {
  let active: WorkerTelemetry | null = null;
  return {
    start(): Scope {
      const exporter = new InMemorySpanExporter();
      const telemetry = createWorkerTelemetry({
        serviceName: 'room-test',
        serviceVersion: '1',
        environment: 'test',
        buildSha: 'test',
        exporter,
      });
      active = telemetry;
      return { exporter, telemetry };
    },
    async dispose(): Promise<void> {
      await active?.shutdown();
      active = null;
      trace.disable();
      context.disable();
    },
  };
}

async function liveAuthorityFailure(scope: Scope): Promise<void> {
  const { exporter, telemetry } = scope;
  const value = { seed: 'race', tick: 1, input: 4 };
  const error = new ReproducibleError(
    'literal mechanics failure',
    {},
    { format: 'example.v1', value }
  );
  await observeRoomLiveError(error, gameRoomModule.name);
  await telemetry.forceFlush();
  const failure = exporter
    .getFinishedSpans()
    .find((span) => span.name === 'room.live.failure');
  expect(failure?.status.code).toBe(2);
  expect(failure?.attributes[ATTR.APP_ROOM_MODULE]).toBe(gameRoomModule.name);
  expect(
    JSON.parse(String(failure?.attributes[ATTR.APP_ERROR_REPRODUCTION]))
  ).toEqual(value);
  expect(failure?.events[0]?.attributes?.[ATTR.EXCEPTION_MESSAGE]).toBe(
    'literal mechanics failure'
  );
}

async function alarmRestorationFailure(
  scope: Scope,
  testState: ReturnType<typeof createTestState>
): Promise<void> {
  const { exporter, telemetry } = scope;
  const RoomObject = createDurableObjectAdapter({
    modules: [gameRoomModule],
    clock: { now: () => 1 },
    createId: () => 'generated-id',
    telemetry: () => telemetry,
  });
  const room = new RoomObject(testState.state, {});
  await expect(room.alarm?.()).rejects.toThrow('literal alarm storage failure');
  await testState.drain();
  const alarm = exporter
    .getFinishedSpans()
    .find((span) => span.name === 'room.alarm');
  expect(alarm?.status.code).toBe(2);
  expect(alarm?.events[0]?.attributes?.[ATTR.EXCEPTION_MESSAGE]).toBe(
    'literal alarm storage failure'
  );
}

async function hibernatedSpans(scope: Scope): Promise<void> {
  const { exporter, telemetry } = scope;
  const closed: SocketClose[] = [];
  const socket = createHibernatedSocket(closed);
  const testState = createTestState([socket]);
  const RoomObject = createDurableObjectAdapter({
    modules: [gameRoomModule],
    clock: { now: () => 1 },
    createId: () => 'generated-id',
    telemetry: () => telemetry,
  });
  const room = new RoomObject(testState.state, {});

  const response = await room.fetch(
    new Request('https://room.test/room', {
      headers: {
        traceparent: `00-${UPGRADE_TRACE_ID}-2222222222222222-01`,
      },
    })
  );
  expect(response.status).toBe(400);
  await room.webSocketMessage?.(socket, '{bad json');
  await room.webSocketError?.(socket, new Error('socket failed'));
  await testState.drain();
  expectHibernatedSpans(exporter.getFinishedSpans(), closed, testState);
}

function expectHibernatedSpans(
  spans: ReturnType<InMemorySpanExporter['getFinishedSpans']>,
  closed: SocketClose[],
  testState: ReturnType<typeof createTestState>
): void {
  const upgrade = spans.find((span) => span.name === 'room.websocket.upgrade');
  const message = spans.find((span) => span.name === 'room.websocket.message');
  const socketError = spans.find(
    (span) => span.name === 'room.websocket.error'
  );
  expect(upgrade?.spanContext().traceId).toBe(UPGRADE_TRACE_ID);
  expect(upgrade?.attributes[ATTR.HTTP_RESPONSE_STATUS_CODE]).toBe(400);
  expect(message?.spanContext().traceId).not.toBe(CONNECTION_TRACE_ID);
  expect(message?.links[0]?.context.traceId).toBe(CONNECTION_TRACE_ID);
  expect(message?.attributes[ATTR.USER_ID]).toBe('user-1');
  expect(message?.attributes[ATTR.APP_ROOM_TOPIC]).toBe('topic-1');
  expect(message?.attributes[ATTR.APP_ROOM_OUTCOME]).toBe('invalid_frame');
  expect(socketError?.spanContext().traceId).not.toBe(CONNECTION_TRACE_ID);
  expect(socketError?.links[0]?.context.traceId).toBe(CONNECTION_TRACE_ID);
  expect(socketError?.status.message).toBe('socket failed');
  expect(closed).toContainEqual({ code: 1003, reason: 'invalid JSON frame' });
  expect(testState.scheduled).toHaveLength(3);
}

describe('room Durable Object observability', () => {
  const scope = telemetryScope();

  afterEach(() => scope.dispose());

  test('the live authority error boundary retains its complete replay diagnostic', () =>
    liveAuthorityFailure(scope.start()));

  // regression: room-alarm-failure-not-observed
  test('alarm restoration failures retain the exception and flush before returning', async () => {
    const started = scope.start();
    const testState = createTestState([]);
    await testState.state.storage.put(
      roomDoKeyNs(gameRoomModule.name).topic,
      'space:friday'
    );
    testState.state.storage.list = async () => {
      throw new Error('literal alarm storage failure');
    };
    await alarmRestorationFailure(started, testState);
  });

  test('continues upgrade context and reconnects hibernated message/error spans', () =>
    hibernatedSpans(scope.start()));
});

function createHibernatedSocket(closed: SocketClose[]): WebSocket {
  return fakeHibernatableSocket(
    {
      connId: 'connection-1',
      identityRaw: 'user-1',
      clientId: 'client-1',
      moduleName: gameRoomModule.name,
      topic: 'topic-1',
      traceparent: `00-${CONNECTION_TRACE_ID}-1111111111111111-01`,
    },
    [],
    closed
  );
}
