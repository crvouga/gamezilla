import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type HostedCountRow = { readonly hosted: number | string };

export function liveHostedSpacesCountSql(args: {
  readonly memberId: string;
  readonly exceptSpaceId: string | null;
}): Sql<HostedCountRow> {
  return sql<HostedCountRow>`
    SELECT COUNT(*) AS hosted
    FROM spaces
    WHERE (stopped_at IS NULL AND ended_at IS NULL)
      AND deleted_at IS NULL
      AND (host_member_id = ${args.memberId} OR host_account_id = ${args.memberId})
      AND id <> ${args.exceptSpaceId ?? ''}
  `;
}
