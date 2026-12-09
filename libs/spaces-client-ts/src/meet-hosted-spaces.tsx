import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { useLimitDecision } from '@libs/permissions-client-ts/use-can';
import { LIMIT } from '@libs/permissions-shared-ts/permission-catalog';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { AbsentWhilePending } from '@pkgs/ui-root-client-ts/absent-while-pending';
import { usePathname, useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { type Accessor, createEffect, createMemo, Show } from 'solid-js';
import { useHostingInvite } from './hosting-invite';
import { hostingOverLimit } from './hosting-over-limit';
import { SpaceProbe } from './space-probe';
import { spaceDetailHref } from './space-routes';

type IdRow = { readonly id: string };
type ArgsRow = { readonly args: string };

function routeSpaceId(path: string): string | null {
  const match = /^\/space\/([^/?#]+)/.exec(path);
  return match?.[1] ?? null;
}

function spaceIdFromArgs(args: string): string | null {
  try {
    const parsed: unknown = JSON.parse(args);
    if (typeof parsed !== 'object' || parsed === null || !('spaceId' in parsed))
      return null;
    const id = parsed.spaceId;
    return typeof id === 'string' && id.length > 0 ? id : null;
  } catch {
    return null;
  }
}

function idsOf(rows: readonly IdRow[]): ReadonlySet<string> {
  return new Set(rows.map((row) => row.id));
}

type Read<T> = {
  readonly value: Accessor<T>;
  readonly isLoading: Accessor<boolean>;
};

function useLiveHostedIds(): Read<readonly string[]> {
  const myId = useMyId();
  const query = createQuery(
    () => sql<IdRow>`
    SELECT id FROM spaces
    WHERE (stopped_at IS NULL AND ended_at IS NULL)
      AND deleted_at IS NULL
      AND (host_member_id = ${myId()} OR host_account_id = ${myId()})
    ORDER BY created_at ASC
  `
  );
  return {
    value: createMemo(() => query.rows().map((row) => row.id)),
    isLoading: query.isLoading,
  };
}

function useRejectedCreateIds(): Read<ReadonlySet<string>> {
  const query = createQuery(
    () => sql<ArgsRow>`
    SELECT m.args AS args
    FROM sync_engine_write_rejections AS r
    INNER JOIN sync_engine_mutations AS m ON m.id = r.mutation_id
    WHERE r.deleted_at IS NULL
      AND r.code = ${'limit_reached'}
      AND m.name IN (${'startSpace'}, ${'createSpace'})
  `
  );
  const value = createMemo(() => {
    const ids = new Set<string>();
    for (const row of query.rows()) {
      const id = spaceIdFromArgs(row.args);
      if (id !== null) ids.add(id);
    }
    return ids;
  });
  return { value, isLoading: query.isLoading };
}

function useFlaggedHosted(): Read<boolean> {
  const myId = useMyId();
  const query = createQuery(
    () => sql<IdRow>`
    SELECT id FROM spaces
    WHERE hosting_limit_reached = ${true}
      AND (stopped_at IS NULL AND ended_at IS NULL)
      AND deleted_at IS NULL
      AND (host_member_id = ${myId()} OR host_account_id = ${myId()})
    LIMIT 1
  `
  );
  return {
    value: createMemo(() => query.rows().length > 0),
    isLoading: query.isLoading,
  };
}

function useStoppedHostedIds(): Read<ReadonlySet<string>> {
  const myId = useMyId();
  const query = createQuery(
    () => sql<IdRow>`
    SELECT id FROM spaces
    WHERE (stopped_at IS NOT NULL OR ended_at IS NOT NULL)
      AND (host_member_id = ${myId()} OR host_account_id = ${myId()})
  `
  );
  return {
    value: createMemo(() => idsOf(query.rows())),
    isLoading: query.isLoading,
  };
}

/**
 * The device whose later space was the one too many follows the earlier
 * space, and the account is invited to Plus.
 */
export function MeetHostedSpaces(): JSX.Element {
  const path = usePathname();
  const router = useRouter();
  const live = useLiveHostedIds();
  const rejected = useRejectedCreateIds();
  const stopped = useStoppedHostedIds();
  const flagged = useFlaggedHosted();
  const invited = useHostingInvite();
  const settled = createMemo(
    () =>
      !live.isLoading() &&
      !rejected.isLoading() &&
      !stopped.isLoading() &&
      !flagged.isLoading()
  );
  const over = createMemo(
    () =>
      settled() &&
      hostingOverLimit({
        live: live.value(),
        flagged: flagged.value(),
        rejected: rejected.value(),
        stopped: stopped.value(),
        invited: invited.decision() !== null,
      })
  );
  const decision = useLimitDecision(LIMIT.hostedSpaces, () => (over() ? 1 : 0));
  createEffect(
    () => (over() ? decision() : null),
    (answer) => {
      if (answer !== null && !answer.allowed) invited.note(answer);
    }
  );

  createEffect(
    () => {
      const current = routeSpaceId(path());
      const earliest = live.value()[0];
      if (
        !settled() ||
        current === null ||
        earliest === undefined ||
        current === earliest
      )
        return null;
      const refused = rejected.value().has(current);
      const collapsed = flagged.value() && stopped.value().has(current);
      return refused || collapsed ? earliest : null;
    },
    (earliest) => {
      if (earliest !== null) router.replace(spaceDetailHref(earliest));
    }
  );

  return (
    <Show when={settled()} fallback={<AbsentWhilePending reason="invisible" />}>
      <SpaceProbe testId={Handles.spacesHostingLive}>
        {live.value().join(' ')}
      </SpaceProbe>
    </Show>
  );
}
