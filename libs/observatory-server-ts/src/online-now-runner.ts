import { onlineNow } from '@libs/observatory-shared-ts/online-now-query';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { queryRequires } from '@libs/permissions-shared-ts/query-permission';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import { listOnlineNow } from './online-now-list';
import type { SyntheticPopulationPortFactory } from './ports';
import { populationForRead, readerOf } from './query-reader';

export function onlineNowRunner(population: SyntheticPopulationPortFactory) {
  return implementQuery(onlineNow, {
    authorize: queryRequires(PERMISSION.observatoryView),
    async run(ctx, { filter }) {
      return {
        entries: await listOnlineNow(
          readerOf(ctx),
          populationForRead(ctx, population),
          { nowMs: ctx.env.now().getTime(), filter }
        ),
      };
    },
  });
}
