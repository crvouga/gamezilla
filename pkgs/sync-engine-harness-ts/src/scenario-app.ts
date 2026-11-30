import type fc from 'fast-check';

import type { HarnessDomainPack } from './harness-domain-pack';
import type { SyncHarnessBase } from './harness-types';
import type { RestartClientOpts } from './lifecycle';

export type DomainOp = {
  readonly clientId: string;
  readonly mutation: string;
  readonly args: Record<string, unknown>;
};

export type ServerOp = {
  readonly name: string;
  readonly args: Record<string, unknown>;
};

export function domainOp(
  clientId: string,
  mutation: string,
  args: Record<string, unknown>
): DomainOp {
  return { clientId, mutation, args };
}

export function serverOp(
  name: string,
  args: Record<string, unknown>
): ServerOp {
  return { name, args };
}

export type SyncApp = {
  readonly pack: HarnessDomainPack;
  readonly domainOpArbs: (ctx: {
    readonly clientIds: readonly string[];
  }) => fc.Arbitrary<DomainOp>[];
  readonly serverOpArbs?: (ctx: {
    readonly clientIds: readonly string[];
  }) => fc.Arbitrary<ServerOp>[];
  readonly serverOps?: Record<
    string,
    (surface: SyncHarnessBase, args: Record<string, unknown>) => Promise<void>
  >;
  readonly restartOptsForVariant?: (variant: string) => RestartClientOpts;
};
