import { isSyntheticPopulationAddress } from '@libs/synthetic-population-shared-ts/telemetry-population';
import type { VerifiedSession } from '@pkgs/auth-root-shared-ts/verified-session';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';

export async function sessionTelemetryPopulation(
  tx: SqlTx,
  session: VerifiedSession
): Promise<boolean | undefined> {
  if (session.synthetic === true) return true;
  if (await isSyntheticPopulationAddress(tx, session.email)) return true;
  return session.synthetic;
}
