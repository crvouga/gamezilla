import { replayDecision } from '@libs/synthetic-population-shared-ts/decision-replay';
import type { EventRecord } from './records';
import { jsonValue } from './records';

function replayTextOf(context: unknown): unknown {
  const value = jsonValue(context);
  if (typeof value !== 'object' || value === null || !('replay' in value))
    return null;
  const text = value.replay;
  if (typeof text !== 'string') return null;
  const parsed: unknown = JSON.parse(text);
  return parsed;
}

export function replaySyntheticPopulationDecisions(
  events: readonly EventRecord[]
) {
  return events
    .filter((event) => event.event === 'DecisionSelected')
    .map((event) => {
      try {
        const replay = replayTextOf(event.context);
        return {
          eventId: event.id,
          createdAt: event.created_at,
          version: event.application_version,
          result: replayDecision(replay),
        };
      } catch {
        return {
          eventId: event.id,
          createdAt: event.created_at,
          version: event.application_version,
          result: null,
        };
      }
    });
}
