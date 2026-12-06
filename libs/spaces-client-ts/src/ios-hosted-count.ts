import { liveHostedSpacesCountSql } from '@libs/spaces-shared-ts/hosted-spaces-sql';

export function hostedSpacesCountSql(memberId: string) {
  return liveHostedSpacesCountSql({ memberId, exceptSpaceId: null });
}
