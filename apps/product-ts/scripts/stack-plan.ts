// @io-wall-ok filesystem

import { rmSync, writeFileSync } from 'node:fs';
import type { PortReservation } from './free-port';
import { reservePort } from './free-port';
import { instanceDataDir } from './manifest';
import type { StackOptions } from './stack-options';
import { planPath } from './stack-plan-file';
import { withdrawAllServices } from './stack-services';

export type StackPlan = {
  readonly options: StackOptions;
  readonly dataDir: string;
  readonly apiOrigin: string;
  readonly webOrigin: string | null;
  readonly ports: {
    readonly api: number;
    readonly google: number;
    readonly apple: number;
    readonly billing: number;
    readonly web: number | null;
    readonly postgres: number;
    readonly openAi: number;
    readonly s3: number;
    readonly observability: {
      readonly collector: number;
      readonly tempo: number;
      readonly grafana: number;
    };
    readonly apiNodes: readonly number[];
    readonly population: readonly number[];
  };
};

function loopback(port: number): string {
  return `http://127.0.0.1:${String(port)}`;
}

export async function createStackPlan(
  repoRoot: string,
  options: StackOptions
): Promise<StackPlan> {
  rmSync(planPath(repoRoot, options.instanceId), { force: true });
  const dataDir = instanceDataDir(repoRoot, options);
  withdrawAllServices(dataDir);
  const held: PortReservation[] = [];
  const take = (port = 0): number => {
    const reservation = reservePort(port);
    held.push(reservation);
    return reservation.port;
  };
  try {
    const ports: StackPlan['ports'] = {
      api: take(),
      google: take(),
      apple: take(),
      billing: take(),
      web: options.withWeb ? take(options.webPort ?? 0) : null,
      postgres: take(),
      openAi: take(),
      s3: take(),
      observability: { collector: take(), tempo: take(), grafana: take() },
      apiNodes: Array.from({ length: options.apiNodes }, () => take()),
      population: Array.from(
        { length: options.syntheticPopulationWorkers },
        () => take()
      ),
    };
    const plan: StackPlan = {
      options,
      dataDir,
      apiOrigin: loopback(ports.api),
      webOrigin: ports.web === null ? null : loopback(ports.web),
      ports,
    };
    writeFileSync(
      planPath(repoRoot, options.instanceId),
      `${JSON.stringify(plan, null, 2)}\n`,
      'utf8'
    );
    return plan;
  } finally {
    await Promise.all(held.map((reservation) => reservation.release()));
  }
}
