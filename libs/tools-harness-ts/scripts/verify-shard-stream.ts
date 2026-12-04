import { present } from '@pkgs/assert-root-shared-ts/present';
import { taskBudgetSeconds } from './verify-budget';
import type { StreamSnapshot } from './verify-shard-diagnosis';
import type { VerifyTask } from './verify-shards';

const TAIL_LINES = 40;
const LOG_TAIL_CHARACTERS = 65536;
const EXITED =
  /command finished with error|command .*exited|error: script .*exited with code [1-9]/;
const FAILURE = new RegExp(`${EXITED.source}|^\\(fail\\)`);
type TaskFailure = Omit<StreamSnapshot['failed'][number], 'taskId'>;
type StreamPorts = {
  readonly now: () => number;
  readonly completed: (task: VerifyTask) => boolean;
  readonly env?: NodeJS.ProcessEnv;
};

function tailOf(output: string): string {
  return output.trimEnd().split('\n').slice(-TAIL_LINES).join('\n');
}

function failedTaskIds(
  text: string,
  tasks: readonly VerifyTask[]
): readonly string[] {
  const listed = /^\s*Failed:\s+(.+)$/.exec(text)?.[1];
  if (listed !== undefined) return listed.split(/,\s*/);
  const exit = /^command \((.+)\) .+ run (\S+) exited \(([1-9]\d*)\)$/.exec(
    text
  );
  if (exit === null) return [];
  const directory = present(exit[1], 'exit[1]').replaceAll('\\', '/');
  return tasks
    .filter((task) => {
      const relative = task.directory
        .replaceAll('\\', '/')
        .replace(/^\.\//, '');
      return (
        task.taskId.endsWith(`#${exit[2]}`) &&
        (directory === relative || directory.endsWith(`/${relative}`))
      );
    })
    .map((task) => task.taskId);
}

type StreamEvent = { source: string; text: string; level?: unknown };

function isStreamEvent(value: unknown): value is StreamEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    'text' in value &&
    'source' in value &&
    typeof value.text === 'string' &&
    typeof value.source === 'string'
  );
}

function parseEvent(line: string): StreamEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }
  return isStreamEvent(parsed) ? parsed : null;
}

function dependenciesFinished(
  task: VerifyTask,
  clocks: {
    readonly started: Map<string, number>;
    readonly finished: Map<string, number>;
  },
  now: number,
  log: (line: string) => void
): void {
  for (const id of task.dependencies) {
    const start = clocks.started.get(id);
    if (start === undefined) continue;
    const seconds = (now - start) / 1000;
    log(
      `COMPLETE ${id}; elapsed: ${seconds.toFixed(1)}s; finished before ${task.taskId} started`
    );
    clocks.finished.set(id, seconds);
    clocks.started.delete(id);
  }
}

function isBrowserPass(event: StreamEvent): boolean {
  return (
    event.source.startsWith('@apps/product-ts#test:release-journeys:') &&
    event.text.startsWith('production-browser PASS ')
  );
}

type StreamState = {
  readonly tasks: readonly VerifyTask[];
  readonly byId: ReadonlyMap<string, VerifyTask>;
  readonly logs: Map<string, string>;
  readonly started: Map<string, number>;
  readonly finished: Map<string, number>;
  readonly failed: Map<string, TaskFailure>;
  readonly log: (line: string) => void;
  readonly ports: StreamPorts;
};

function reportFailure(state: StreamState, id: string, detail: string): void {
  const task = state.byId.get(id);
  if (task === undefined) return;
  const seconds =
    (state.ports.now() - (state.started.get(id) ?? state.ports.now())) / 1000;
  state.log(
    `FAILED ${id}; command: ${task.command}; elapsed: ${seconds.toFixed(3)}s; ${detail}`
  );
  const output = state.logs.get(id) ?? '';
  state.log(output);
  state.failed.set(id, { seconds, detail, tail: tailOf(output) });
}

function handleUnattributed(state: StreamState, event: StreamEvent): void {
  for (const id of failedTaskIds(event.text, state.tasks)) {
    if (!state.failed.has(id)) reportFailure(state, id, event.text);
    state.started.delete(id);
  }
  if (event.text.includes('command finished with error, but continuing'))
    return;
  state.log(event.text);
}

function startTask(state: StreamState, task: VerifyTask, source: string): void {
  state.started.set(source, state.ports.now());
  state.log(
    `START ${source}; command: ${task.command}; budget: ${taskBudgetSeconds(source, true, state.ports.env)}s`
  );
}

function appendLog(state: StreamState, event: StreamEvent): void {
  state.logs.set(
    event.source,
    `${state.logs.get(event.source) ?? ''}${event.text}\n`.slice(
      -LOG_TAIL_CHARACTERS
    )
  );
}

function handleTaskEvent(
  state: StreamState,
  task: VerifyTask,
  event: StreamEvent
): void {
  if (isBrowserPass(event)) state.log(event.text);
  const begun = /^cache (miss|bypass|hit)/.exec(event.text)?.[1];
  if (begun) dependenciesFinished(task, state, state.ports.now(), state.log);
  if (begun === 'miss' || begun === 'bypass')
    startTask(state, task, event.source);
  if (begun === 'hit')
    state.log(`COMPLETE ${event.source}; cached; elapsed: 0s`);
  appendLog(state, event);
  if (event.level === 'error' || FAILURE.test(event.text)) {
    reportFailure(state, event.source, event.text);
    if (EXITED.test(event.text)) state.started.delete(event.source);
  }
}

function handleLine(state: StreamState, raw: string): void {
  const event = parseEvent(raw);
  if (event === null) {
    state.log(raw);
    return;
  }
  const task = state.byId.get(event.source);
  if (task === undefined) handleUnattributed(state, event);
  else handleTaskEvent(state, task, event);
}

function tick(state: StreamState): string[] {
  const timedOut: string[] = [];
  for (const [id, start] of state.started) {
    const seconds = (state.ports.now() - start) / 1000;
    const task = present(state.byId.get(id), 'byId.get(id)');
    const budget = taskBudgetSeconds(id, true, state.ports.env);
    if (state.ports.completed(task)) {
      state.log(
        `COMPLETE ${id}; elapsed: ${seconds.toFixed(1)}s; successful cache artifact written`
      );
      state.finished.set(id, seconds);
      state.started.delete(id);
    } else if (seconds > budget) {
      state.log(
        `TIMEOUT ${id}; command: ${task.command}; elapsed: ${seconds.toFixed(1)}s; budget: ${budget}s`
      );
      timedOut.push(id);
    }
  }
  return timedOut;
}

function heartbeat(state: StreamState): void {
  state.log(
    `Verification heartbeat: ${state.started.size} running; ${[...state.started].map(([id, start]) => `${id} ${((state.ports.now() - start) / 1000).toFixed(0)}s`).join('; ')}`
  );
}

export function taskStream(
  tasks: readonly VerifyTask[],
  log: (line: string) => void,
  ports: StreamPorts
) {
  const state: StreamState = {
    tasks,
    byId: new Map(tasks.map((task) => [task.taskId, task])),
    logs: new Map(),
    started: new Map(),
    finished: new Map(),
    failed: new Map(),
    log,
    ports,
  };
  const line = (raw: string): void => handleLine(state, raw);
  return Object.assign(line, {
    tick: () => tick(state),
    heartbeat: () => heartbeat(state),
    snapshot: (): StreamSnapshot =>
      streamSnapshot(ports, state.started, state.finished, state.failed),
  });
}

function streamSnapshot(
  context: Pick<StreamPorts, 'now' | 'env'>,
  started: ReadonlyMap<string, number>,
  finished: ReadonlyMap<string, number>,
  failed: ReadonlyMap<string, TaskFailure>
): StreamSnapshot {
  const now = context.now();
  const running = [...started].map(([taskId, start]) => ({
    taskId,
    seconds: (now - start) / 1000,
  }));
  return {
    running,
    finished: [...finished].map(([taskId, seconds]) => ({ taskId, seconds })),
    failed: [...failed].map(([taskId, item]) => ({ taskId, ...item })),
    overBudget: running
      .map((task) => ({
        ...task,
        budget: taskBudgetSeconds(task.taskId, true, context.env),
      }))
      .filter((task) => task.seconds > task.budget),
  };
}

export function redactSecrets(text: string, env: NodeJS.ProcessEnv): string {
  let safe = text;
  for (const [key, value] of Object.entries(env))
    if (
      /(TOKEN|SECRET|PASSWORD|ACCESS_KEY|DATABASE_URL|PRIVATE_KEY)/.test(key) &&
      value &&
      value.length >= 4
    )
      safe = safe.replaceAll(value, '[REDACTED]');
  return safe;
}
