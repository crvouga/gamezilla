import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import {
  type Accessor,
  createEffect,
  createSignal,
  type Setter,
} from 'solid-js';
import type { SqlNotebookDoc } from './notebook-doc';
import { createEmptyNotebook } from './notebook-doc';
import type { NotebookStore } from './notebook-store';
import { useNotebookStore } from './notebook-store-context';
import type { SqlDialect } from './sql-dialect';
import { starterSqlForDialect } from './sql-dialect';

export type NotebookDocState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly doc: SqlNotebookDoc }
  | { readonly status: 'error'; readonly message: string };

export type NotebookDocSetter = (
  next: SqlNotebookDoc | ((prev: SqlNotebookDoc) => SqlNotebookDoc)
) => void;

type LoadArgs = {
  readonly store: NotebookStore;
  readonly createId: () => string;
  readonly setState: Setter<NotebookDocState>;
  readonly id: string;
  readonly dialectValue: SqlDialect;
};

export function useNotebookDoc(args: {
  readonly nodeId: Accessor<string>;
  readonly dialect: Accessor<SqlDialect>;
  readonly active: Accessor<boolean>;
}): {
  readonly state: Accessor<NotebookDocState>;
  readonly setDoc: NotebookDocSetter;
  readonly resetDoc: () => void;
  readonly reload: () => void;
} {
  const { nodeId, dialect, active } = args;
  const store = useNotebookStore();
  const createId = useCreateId();
  const timers = useTimers();
  const [state, setState] = createSignal<NotebookDocState>({
    status: 'loading',
  });
  const [attempt, setAttempt] = createSignal(0);
  const saveHandle: { current: unknown } = { current: null };

  createEffect(
    () =>
      active()
        ? { id: nodeId(), dialectValue: dialect(), attempt: attempt() }
        : null,
    (wanted) => {
      if (wanted === null) return;
      return startLoad({
        store,
        createId,
        setState,
        id: wanted.id,
        dialectValue: wanted.dialectValue,
      });
    }
  );

  const setDoc: NotebookDocSetter = (updater) => {
    setState((prev) => {
      if (prev.status !== 'ready') return prev;
      const next = typeof updater === 'function' ? updater(prev.doc) : updater;
      scheduleSave(store, timers, saveHandle, next);
      return { status: 'ready', doc: next };
    });
  };

  const resetDoc = (): void => {
    const doc = createEmptyNotebook({
      nodeId: nodeId(),
      cellId: createId(),
      starterSql: starterSqlForDialect(dialect()),
    });
    setDoc(doc);
  };

  const reload = (): void => {
    setAttempt((count) => count + 1);
  };

  return { state, setDoc, resetDoc, reload };
}

/** Starts loading a notebook; the returned cleanup cancels stale results. */
function startLoad(args: LoadArgs): () => void {
  let cancelled = false;
  args.setState({ status: 'loading' });
  void loadNotebook(args, () => cancelled);
  return () => {
    cancelled = true;
  };
}

async function loadNotebook(
  args: LoadArgs,
  isCancelled: () => boolean
): Promise<void> {
  const { store, createId, setState, id, dialectValue } = args;
  try {
    const loaded = await store.load(id);
    if (isCancelled()) return;
    if (loaded !== null) {
      setState({ status: 'ready', doc: loaded });
      return;
    }
    const doc = createEmptyNotebook({
      nodeId: id,
      cellId: createId(),
      starterSql: starterSqlForDialect(dialectValue),
    });
    setState({ status: 'ready', doc });
    await store.save(doc);
  } catch (err) {
    if (isCancelled()) return;
    setState({
      status: 'error',
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

function scheduleSave(
  store: NotebookStore,
  timers: Timers,
  handleRef: { current: unknown },
  doc: SqlNotebookDoc
): void {
  if (handleRef.current != null) timers.clearTimeout(handleRef.current);
  handleRef.current = timers.setTimeout(() => {
    void store.save(doc);
  }, 300);
}
