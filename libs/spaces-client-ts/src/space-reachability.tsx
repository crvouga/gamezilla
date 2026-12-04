import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useBreadcrumbNav } from '@pkgs/ui-root-client-ts/use-breadcrumb-nav';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createSignal,
  Show,
  untrack,
} from 'solid-js';
import {
  type SpaceRoomAdmission,
  useSpaceRoomAdmission,
} from './space-room-admission';
import { SpaceUnreachableScreenView } from './space-unreachable-screen-view';
import { useSpaceDisplayTitle } from './use-space-display-title';
import { useSpaceRoomSelector } from './use-space-room-selector';

export const SPACE_REACH_WAIT_MS = 10_000;

export const SPACE_REACH_RECHECK_MS = 30_000;

type SpaceReach = {
  readonly unreachable: Accessor<boolean>;
  readonly tryAgain: () => void;
};

type AskDue = { readonly run: number; readonly asks: number };

type AskChain = {
  run: number;
  timer: ReturnType<Timers['setTimeout']> | null;
};

type AskOutcome = 'refused' | 'ask-again';

type Logger = ReturnType<typeof useLogger>;

function reportAdmission(
  logger: Logger,
  context: { readonly spaceId: string; readonly asks: number },
  admission: SpaceRoomAdmission
): AskOutcome {
  const waitedMs =
    SPACE_REACH_WAIT_MS + (context.asks - 1) * SPACE_REACH_RECHECK_MS;
  const details = { ...context, waitedMs };
  if (admission.verdict === 'refused') {
    logger.warn('Space declared unreachable', {
      ...details,
      reason: admission.reason,
    });
    return 'refused';
  }
  logger.info('Space room not answering yet; not refused', {
    ...details,
    verdict: admission.verdict,
    ...(admission.verdict === 'unknown' ? { reason: admission.reason } : {}),
  });
  return 'ask-again';
}

function useAskChain(args: {
  readonly ask: (asks: number) => Promise<AskOutcome>;
  readonly onRefused: () => void;
}): { readonly start: () => void; readonly cancel: () => void } {
  const timers = useTimers();
  const [due, setDue] = createSignal<AskDue | null>(null);
  const chain: AskChain = { run: 0, timer: null };

  const cancel = (): void => {
    chain.run += 1;
    if (chain.timer !== null) timers.clearTimeout(chain.timer);
    chain.timer = null;
  };

  const armAsk = (run: number, asks: number, delayMs: number): void => {
    chain.timer = timers.setTimeout(() => {
      chain.timer = null;
      setDue({ run, asks });
    }, delayMs);
  };

  createEffect(due, (current) => {
    if (current === null) return;
    void args.ask(current.asks).then((answer) => {
      if (current.run !== chain.run) return;
      if (answer === 'refused') {
        args.onRefused();
        return;
      }
      armAsk(current.run, current.asks + 1, SPACE_REACH_RECHECK_MS);
    });
  });

  const start = (): void => {
    cancel();
    armAsk(chain.run, 1, SPACE_REACH_WAIT_MS);
  };
  return { start, cancel };
}

export function useSpaceReach(spaceId: Accessor<string>): SpaceReach {
  const engine = useSyncEngine();
  const logger = useLogger('space-room');
  const askAdmission = useSpaceRoomAdmission(spaceId);
  const synced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const [unreachable, setUnreachable] = createSignal(false);
  const [attempt, setAttempt] = createSignal(0);

  const ask = async (asks: number): Promise<AskOutcome> => {
    const admission = await askAdmission();
    return reportAdmission(
      logger,
      { spaceId: untrack(spaceId), asks },
      admission
    );
  };
  const asks = useAskChain({
    ask,
    onRefused: () => setUnreachable(true),
  });

  createEffect(
    (): 'synced' | 'offline' | 'waiting' => {
      attempt();
      if (synced()) return 'synced';
      return engine.status().online ? 'waiting' : 'offline';
    },
    (state) => {
      if (state === 'synced') {
        setUnreachable(false);
        return;
      }
      if (state === 'offline' || untrack(unreachable)) return;
      asks.start();
      return asks.cancel;
    }
  );
  return {
    unreachable,
    tryAgain: () => {
      setUnreachable(false);
      setAttempt((n) => n + 1);
    },
  };
}

/**
 * The space, or — when it can't be reached — word of that with Try again
 * and the way back to Spaces, so nobody waits on a space without end.
 */
export function ReachableSpace(props: {
  readonly spaceId: string;
  readonly children: JSX.Element;
}): JSX.Element {
  const reach = useSpaceReach(() => props.spaceId);
  const nav = useBreadcrumbNav();
  const title = useSpaceDisplayTitle(() => props.spaceId);
  return (
    <Show when={reach.unreachable()} fallback={props.children}>
      <SpaceUnreachableScreenView
        title={title()}
        onRetry={reach.tryAgain}
        onBackToSpaces={nav('/')}
      />
    </Show>
  );
}
