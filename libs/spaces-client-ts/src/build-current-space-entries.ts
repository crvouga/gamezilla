import { isViewerSpaceHost } from '@libs/spaces-shared-ts/resolve-space-presence';

export type CurrentSpaceEntry = {
  spaceId: string;
  role: 'host' | 'guest';
};

export type CurrentSpaceRow = {
  readonly id: string;
  readonly host_member_id: string | null;
  readonly host_account_id: string | null;
  readonly stopped_at: string | null;
};

export function buildCurrentSpaceEntries(
  spaceRows: readonly CurrentSpaceRow[],
  memberId: string
): CurrentSpaceEntry[] {
  const entries: CurrentSpaceEntry[] = [];
  const seen = new Set<string>();
  for (const space of spaceRows) {
    if (space.id.length === 0 || seen.has(space.id)) continue;
    if (space.stopped_at != null) continue;
    seen.add(space.id);
    entries.push({
      spaceId: space.id,
      role: isViewerSpaceHost(
        {
          host_member_id: space.host_member_id,
          host_account_id: space.host_account_id,
          stopped_at: space.stopped_at,
        },
        memberId
      )
        ? 'host'
        : 'guest',
    });
  }
  return entries;
}
