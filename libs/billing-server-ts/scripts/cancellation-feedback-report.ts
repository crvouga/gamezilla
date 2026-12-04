// @io-wall-ok process environment
import { cancellationFeedbackReportCommand } from '@libs/billing-server-ts/cancellation-feedback-report';
import { appPostgresDbScope } from '@libs/db-shared-ts/scope';
import { openPgClient } from '@pkgs/sql-client-postgres-server-ts/connect';

const connectionString = process.env['DATABASE_URL']?.trim();
if (!connectionString)
  throw new Error('Provide DATABASE_URL through the configured secrets runner');
const { sqlClient } = await openPgClient({
  connectionString,
  dbScope: appPostgresDbScope(),
});
try {
  const report = await cancellationFeedbackReportCommand(
    sqlClient,
    process.argv.slice(2)
  );
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} finally {
  await sqlClient.disconnect();
}
