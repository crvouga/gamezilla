import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';

export type PendingOperation = {
  pending: Accessor<boolean>;
  cancel: () => void;
};

type Registration = PendingOperation & { approved: boolean };
type Departure = {
  proceed: () => void;
  affected: readonly PendingOperation[] | undefined;
};

function clearedDeparture(
  departure: Departure | null,
  blocked: () => boolean
): Departure | null {
  if (departure === null) return null;
  const unfinished = departure.affected
    ? departure.affected.some((operation) => operation.pending())
    : blocked();
  return unfinished ? null : departure;
}

function interruptedBy(
  departure: Departure,
  entries: readonly Registration[]
): Registration[] {
  return entries.filter(
    (operation) =>
      operation.pending() &&
      (departure.affected === undefined ||
        departure.affected.some((item) => item.cancel === operation.cancel))
  );
}

export function createPendingNavigation() {
  const [operations, setOperations] = createSignal<Registration[]>([]);
  const [destination, setDestination] = createSignal<Departure | null>(null);
  const blocked = createMemo(() =>
    operations().some((operation) => operation.pending() && !operation.approved)
  );
  const cleared = (): Departure | null =>
    clearedDeparture(destination(), blocked);
  createEffect(cleared, (departure) => {
    if (departure === null) return;
    setDestination(null);
    departure.proceed();
  });
  const register = (operation: PendingOperation): (() => void) => {
    const entry = { ...operation, approved: false };
    setOperations((entries) => [...entries, entry]);
    return () =>
      setOperations((entries) => entries.filter((item) => item !== entry));
  };
  const request = (
    proceed: () => void,
    affected?: readonly PendingOperation[]
  ): void => {
    if (!untrack(blocked)) {
      proceed();
      return;
    }
    if (untrack(destination) === null) setDestination({ proceed, affected });
  };
  const confirm = (): void => {
    const departure = untrack(destination);
    if (departure === null) return;
    const interrupted = interruptedBy(departure, untrack(operations));
    setDestination(null);
    for (const operation of interrupted) operation.approved = true;
    setOperations((entries) => [...entries]);
    for (const operation of interrupted) operation.cancel();
    departure.proceed();
  };
  return {
    blocked,
    pendingOperations: () =>
      operations().filter(
        (operation) => operation.pending() && !operation.approved
      ),
    confirming: () => destination() !== null,
    register,
    request,
    confirm,
    stay: () => setDestination(null),
  };
}

export type PendingNavigation = ReturnType<typeof createPendingNavigation>;
