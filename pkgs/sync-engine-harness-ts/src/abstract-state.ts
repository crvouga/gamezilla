import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import { liveNotes } from './reads';
import type { SyncHarness } from './scenario-system';
import { clientIds, queuedEdits } from './sync-observations';
import type { LedgerWrite } from './write-ledger';
import { serverAppliedMarkers } from './write-ledger';

export type AbstractWrite = Pick<
  LedgerWrite,
  'clientId' | 'mutationId' | 'noteId' | 'piece'
>;

export type AbstractState = {
  readonly pending: ReadonlyMap<string, ReadonlySet<string>>;
  readonly verdicts: ReadonlyMap<string, string>;
  readonly effects: ReadonlyMap<string, number>;
};

export type AbstractMemory = {
  readonly verdicts: Map<string, string>;
  readonly pending: Map<string, Set<string>>;
};

export function emptyAbstractMemory(): AbstractMemory {
  return { verdicts: new Map(), pending: new Map() };
}

function occurrences(body: string, piece: string): number {
  return body.split(piece).length - 1;
}

export async function observeAbstractState(
  s: Run<SyncHarness>,
  writes: readonly AbstractWrite[]
): Promise<AbstractState> {
  const pending = new Map<string, Set<string>>();
  for (const id of await s.read(clientIds)) {
    const queued = await s.read(queuedEdits, id);
    if (queued !== null) pending.set(id, new Set(queued));
  }
  const verdicts = new Map(await s.read(serverAppliedMarkers));
  const bodies = new Map(
    (await s.read(liveNotes, 'server')).map((n) => [n.id, n.body])
  );
  const effects = new Map(
    writes.map((w) => [
      w.mutationId,
      occurrences(bodies.get(w.noteId) ?? '', w.piece),
    ])
  );
  return { pending, verdicts, effects };
}

function verdictViolations(
  memory: AbstractMemory,
  state: AbstractState,
  w: AbstractWrite,
  label: string
): string[] {
  const out: string[] = [];
  const verdict = state.verdicts.get(w.mutationId);
  const effects = state.effects.get(w.mutationId) ?? 0;
  const previous = memory.verdicts.get(w.mutationId);
  if (effects > 1) out.push(`SYNC-02 applied ${effects} times: ${label}`);
  if (previous !== undefined && verdict !== previous) {
    out.push(
      `SYNC-03 verdict changed ${previous} -> ${String(verdict)}: ${label}`
    );
  }
  if (verdict === 'rejected' && effects > 0) {
    out.push(`SYNC-03 rejected mutation has an effect: ${label}`);
  }
  return out;
}

function pendingViolations(
  memory: AbstractMemory,
  state: AbstractState,
  w: AbstractWrite,
  label: string
): string[] {
  const held = state.pending.get(w.clientId);
  if (held === undefined) return [];
  const out: string[] = [];
  const verdict = state.verdicts.get(w.mutationId);
  const wasPending = memory.pending.get(w.clientId)?.has(w.mutationId);
  const stillPending = held.has(w.mutationId);
  if (verdict === undefined && !stillPending) {
    out.push(`SYNC-01 saved mutation lost: ${label}`);
  }
  if (wasPending === true && !stillPending && verdict === undefined) {
    out.push(`SYNC-05 pending entry vanished without a verdict: ${label}`);
  }
  return out;
}

export function abstractStepViolations(
  memory: AbstractMemory,
  state: AbstractState,
  writes: readonly AbstractWrite[]
): string[] {
  const out: string[] = [];
  for (const w of writes) {
    const label = `${w.clientId} ${w.mutationId}`;
    out.push(
      ...verdictViolations(memory, state, w, label),
      ...pendingViolations(memory, state, w, label)
    );
  }
  return out;
}

export function remember(memory: AbstractMemory, state: AbstractState): void {
  for (const [id, verdict] of state.verdicts) memory.verdicts.set(id, verdict);
  for (const [client, held] of state.pending) {
    memory.pending.set(client, new Set(held));
  }
}
