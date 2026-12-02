import { checkpointSchema } from '@libs/synthetic-population-shared-ts/config';
import {
  type Inspection,
  inspectionSchema,
} from '@libs/synthetic-population-shared-ts/inspection';
import {
  POPULATION_EVENT_CONTEXT_LIMIT,
  POPULATION_RESULT_BYTES,
  POPULATION_TEXT_LIMIT,
  type SyntheticPopulationEventView,
  type SyntheticUserDetail,
  type SyntheticUserView,
  type SyntheticWorkerView,
} from '@libs/synthetic-population-shared-ts/population-views';
import { wireInstant } from '@pkgs/sync-engine-results-shared-ts/result-values';
import type { EventRecord, UserRecord, WorkerRecord } from './records';
import { jsonValue } from './records';

const INSPECTION_BYTE_BUDGET = POPULATION_RESULT_BYTES - 64 * 1024;
const INSPECTION_MAX_HALVINGS = 32;

export function clipped(text: string | null): string | null {
  return text === null || text.length <= POPULATION_TEXT_LIMIT
    ? text
    : text.slice(0, POPULATION_TEXT_LIMIT);
}

function instantOrNull(value: string | null): string | null {
  return value === null ? null : wireInstant(value);
}

export function userViewOf(user: UserRecord): SyntheticUserView {
  return {
    id: user.id,
    account_id: user.account_id,
    username: user.username,
    region: user.region,
    paused: user.paused,
    worker_id: user.worker_id,
    generation: user.generation,
    lease_until: instantOrNull(user.lease_until),
    activity: user.activity,
    checkpoint: checkpointSchema.safeParse(user.checkpoint).data ?? null,
    application_version: user.application_version,
    last_action: clipped(user.last_action),
    last_error: clipped(user.last_error),
    inspection_requested_at: instantOrNull(user.inspection_requested_at),
    persona: user.persona,
    created_at: wireInstant(user.created_at),
    updated_at: wireInstant(user.updated_at),
  };
}

function inspectionOf(user: UserRecord): Inspection | null {
  let raw = user.inspection;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const parsed = inspectionSchema.safeParse(raw);
  return parsed.success && parsed.data.generation === user.generation
    ? parsed.data
    : null;
}

function byteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

function fitted(inspection: Inspection): Inspection {
  let html = inspection.html;
  for (let halvings = 0; halvings < INSPECTION_MAX_HALVINGS; halvings++) {
    if (byteLength({ ...inspection, html }) <= INSPECTION_BYTE_BUDGET) break;
    html = html.slice(0, Math.floor(html.length / 2));
  }
  return { ...inspection, html };
}

export function userDetailOf(user: UserRecord): SyntheticUserDetail {
  const inspection = inspectionOf(user);
  return {
    ...userViewOf(user),
    inspection: inspection === null ? null : fitted(inspection),
  };
}

function contextOf(context: unknown): unknown {
  const decoded = jsonValue(context) ?? null;
  const shown =
    typeof decoded === 'object' && decoded !== null && !Array.isArray(decoded)
      ? Object.fromEntries(
          Object.entries(decoded).filter(([key]) => key !== 'replay')
        )
      : decoded;
  const text = JSON.stringify(shown);
  return text.length <= POPULATION_EVENT_CONTEXT_LIMIT
    ? shown
    : {
        truncated: true,
        preview: text.slice(0, POPULATION_EVENT_CONTEXT_LIMIT),
      };
}

export function eventViewOf(event: EventRecord): SyntheticPopulationEventView {
  return {
    id: event.id,
    user_id: event.user_id,
    worker_id: event.worker_id,
    generation: event.generation,
    application_version: event.application_version,
    correlation_id: event.correlation_id,
    event: event.event,
    context: contextOf(event.context),
    created_at: wireInstant(event.created_at),
  };
}

export function workerViewOf(worker: WorkerRecord): SyntheticWorkerView {
  return { ...worker, heartbeat_at: wireInstant(worker.heartbeat_at) };
}
