import type { ApplicationEvent } from '@libs/synthetic-population-shared-ts/application-events';
import type { Checkpoint } from '@libs/synthetic-population-shared-ts/config';
import type { Inspection } from '@libs/synthetic-population-shared-ts/inspection';
import type { WorkerAssignment, WorkerRenewal } from './worker-rpc';

export type SessionInput =
  | {
      type: 'start';
      assignment: WorkerAssignment;
      origin: string;
      version: string;
    }
  | { type: 'control'; renewal: WorkerRenewal; draining: boolean }
  | { type: 'activate' }
  | { type: 'sign-in-link'; link: string | null }
  | { type: 'stop' };
export type SessionOutput =
  | { type: 'sign-in-link-requested' }
  | { type: 'authenticated'; token: string }
  | {
      type: 'checkpoint';
      checkpoint: Checkpoint;
      action: string | null;
      error: string | null;
    }
  | { type: 'event'; event: ApplicationEvent }
  | { type: 'inspection'; snapshot: Inspection; requestedAt: string }
  | { type: 'command-completed'; operationId: string }
  | { type: 'closed' };
