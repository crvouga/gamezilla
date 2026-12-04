import { useClientConfig } from '@libs/app-config-client-ts/use-client-config';
import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { useMatchedGameToday } from '@libs/game-matchmaking-client-ts/use-matched-game-today';
import {
  prepareRewardedAds,
  showRewardedAd,
} from '@libs/permissions-client-ts/rewarded-ad';
import {
  usePermissions,
  useQuotaLedger,
} from '@libs/permissions-client-ts/use-permissions';
import {
  AD_REWARDS_PER_DAY,
  adRewardQuota,
  utcDayStartMs,
} from '@libs/permissions-shared-ts/ad-reward';
import { claimAdRewardMutation } from '@libs/permissions-shared-ts/claim-ad-reward-mutation';
import {
  ACTION,
  type AppQuota,
  PERMISSION,
} from '@libs/permissions-shared-ts/permission-catalog';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';

function useRewardClaim(limited: () => boolean) {
  const { t } = useLingui();
  const { config } = useClientConfig();
  const myId = useMyId();
  const clock = useClock();
  const ledger = useQuotaLedger(myId);
  const client = useMutationClient();
  const createId = useCreateId();
  const [ready, setReady] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [status, setStatus] = createSignal('');
  const publisher = () => (limited() ? config().rewarded_ads_publisher : null);
  const available = (quota: AppQuota) =>
    publisher() !== null &&
    ready() &&
    ledger.usedIn(adRewardQuota(quota), utcDayStartMs(clock.now())) <
      AD_REWARDS_PER_DAY;

  createEffect(publisher, (id) => {
    if (id !== null && /^ca-pub-\d{16}$/.test(id)) {
      void prepareRewardedAds(id).then(setReady);
    }
  });

  async function watch(quota: AppQuota): Promise<void> {
    if (!available(quota) || busy()) return;
    const owner = myId();
    setBusy(true);
    setStatus('');
    try {
      if (!(await showRewardedAd(quota))) {
        setStatus(t`No reward earned. Try another ad when available.`);
        return;
      }
      if (owner !== myId()) return;
      const result = await client.mutate(claimAdRewardMutation, {
        id: createId(),
        quota,
      });
      setStatus(
        result.ok
          ? t`Extra plays added for today.`
          : t`Couldn't add extra plays.`
      );
    } catch {
      setStatus(t`Couldn't add extra plays.`);
    } finally {
      setBusy(false);
    }
  }

  return { available, busy, status, watch };
}

function UsageRow(props: {
  title: string;
  usage: Decision;
  quota: AppQuota;
  watchLabel: string;
  reward: ReturnType<typeof useRewardClaim>;
}): JSX.Element {
  const { t } = useLingui();
  const caption = () => {
    const { limit, remaining, allowed } = props.usage;
    if (limit === undefined) return allowed ? t`Unlimited` : t`Unavailable`;
    return t`${remaining ?? 0} left today · ${limit} included daily`;
  };
  return (
    <MenuRow
      title={props.title}
      caption={caption()}
      trailing={
        <Show
          when={
            props.usage.limit !== undefined &&
            props.reward.available(props.quota)
          }
        >
          <Button
            title={props.watchLabel}
            disabled={props.reward.busy()}
            onClick={() => void props.reward.watch(props.quota)}
          />
        </Show>
      }
    />
  );
}

export default function UsageScreen(): JSX.Element {
  const { t } = useLingui();
  const permissions = usePermissions();
  const games = useMatchedGameToday();
  const loading = () => permissions.isLoading() || games.isLoading();
  const puzzles = () => permissions.usage(ACTION.puzzleRatedSolve);
  const reward = useRewardClaim(
    () =>
      !loading() &&
      (puzzles().limit !== undefined || games.usage().limit !== undefined)
  );

  return (
    <MenuScreen
      screenId="usage"
      breadcrumbs={[
        { name: <Trans>Settings</Trans>, href: '/more' },
        { name: <Trans>Usage</Trans> },
      ]}
    >
      <Show
        when={!loading()}
        fallback={
          <p role="status">
            <Trans>Loading usage…</Trans>
          </p>
        }
      >
        <MenuSection
          title={t`Daily usage`}
          footer={<Trans>Limits and extra plays reset at midnight UTC.</Trans>}
        >
          <UsageRow
            title={t`Rated puzzles`}
            usage={puzzles()}
            quota={ACTION.puzzleRatedSolve}
            watchLabel={t`Watch ad for 5 puzzles`}
            reward={reward}
          />
          <UsageRow
            title={t`Matched games`}
            usage={games.usage()}
            quota={ACTION.matchedGameStart}
            watchLabel={t`Watch ad for 1 game`}
            reward={reward}
          />
          <Show when={reward.status()}>
            <p role="status">{reward.status()}</p>
          </Show>
        </MenuSection>
        <Show when={permissions.can(PERMISSION.billingView).allowed}>
          <MenuSection>
            <MenuRow title={t`See plans`} href="/more/billing" />
          </MenuSection>
        </Show>
      </Show>
    </MenuScreen>
  );
}
