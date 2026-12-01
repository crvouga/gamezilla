import {
  syntheticPopulationUser,
  syntheticPopulationUserEvents,
} from '@libs/synthetic-population-shared-ts/population-queries';
import { type Accessor, createMemo } from 'solid-js';
import type { UserCommand } from './use-population-operations';
import { usePopulationOperations } from './use-population-operations';
import { usePopulationRead } from './use-population-read';

export function useSyntheticUser(id: Accessor<string>) {
  const record = usePopulationRead(syntheticPopulationUser, () => ({
    id: id(),
  }));
  const operations = usePopulationOperations();
  const shown = createMemo(() => record.shown()?.user ?? undefined);
  const missing = () => record.shown() !== undefined && shown() === undefined;
  return {
    shown,
    loading: record.loading,
    failed: () => record.failed() || missing(),
    snapshot: () => shown()?.inspection ?? null,
    command: (value: UserCommand) => operations.commandUser(id(), value),
    reread: record.reread,
  };
}

export function useSyntheticUserEvents(id: Accessor<string>) {
  const events = usePopulationRead(syntheticPopulationUserEvents, () => ({
    id: id(),
  }));
  return {
    shown: () => events.shown()?.events,
    loading: events.loading,
    failed: events.failed,
    reread: events.reread,
  };
}
