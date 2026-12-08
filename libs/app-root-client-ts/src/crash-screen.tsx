import { reportSolidBoundaryError } from '@libs/app-env-client-ts/browser-boundaries';
import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import {
  APP_VERSION,
  getShortCommitHash,
  hasCommitProvenance,
} from '@libs/app-root-shared-ts/app-metadata';
import { reloadApp } from '@libs/app-root-shared-ts/reload-app';
import { useClock, useTimers } from '@pkgs/clock-client-ts/solid';
import { requestBugReport } from '@pkgs/feedback-client-ts/request-bug-report';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createSignal,
  onCleanup,
  onSettled,
  untrack,
} from 'solid-js';
import type { CrashCopyPhase } from './crash-copy-button';
import { crashRecovery } from './crash-recovery';
import { CrashScreenView, useCrashTitle } from './crash-screen-view';

const COPIED_HOLD_MS = 2000;

type CrashScreenProps = {
  readonly error: Error;
  readonly reset: () => void;
  /** Leave the crashed screen for Spaces; `reset` re-renders in place. */
  readonly goToSpaces: (reset: () => void) => void;
  readonly copyError: (text: string) => Promise<void>;
};

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

function buildVersion(): string {
  return hasCommitProvenance()
    ? `${APP_VERSION} (${getShortCommitHash()})`
    : APP_VERSION;
}

function useCrashTrace(error: () => Error): () => string | undefined {
  const logger = createLogger({ name: 'crash-screen', now: useClock().now });
  const [traceId, setTraceId] = createSignal<string>();
  let mounted = true;
  onCleanup(() => {
    mounted = false;
  });
  onSettled(() => {
    const exception = untrack(error);
    try {
      const id = reportSolidBoundaryError(exception);
      if (mounted && id !== undefined && !/^0+$/.test(id)) setTraceId(id);
    } catch (reportFailure: unknown) {
      logger.error('crash could not be reported', {
        error: toError(reportFailure).message,
      });
    }
  });
  return traceId;
}

function useCrashCopy(copyError: (text: string) => Promise<void>): {
  readonly phase: () => CrashCopyPhase;
  readonly copy: (text: string) => Promise<void>;
} {
  const timers = useTimers();
  const [phase, setPhase] = createSignal<CrashCopyPhase>('idle');
  let mounted = true;
  onCleanup(() => {
    mounted = false;
  });
  createEffect(
    () => phase(),
    (current) => {
      if (current !== 'copied') return;
      const handle = timers.setTimeout(() => setPhase('idle'), COPIED_HOLD_MS);
      return () => timers.clearTimeout(handle);
    }
  );
  const copy = async (text: string): Promise<void> => {
    setPhase('pending');
    try {
      await copyError(text);
      if (mounted) setPhase('copied');
    } catch {
      if (mounted) setPhase('error');
    }
  };
  return { phase, copy };
}

export function crashCopyText(args: {
  readonly title: string;
  readonly message: string;
  readonly reference: string | undefined;
}): string {
  return [
    args.title,
    args.message,
    args.reference === undefined ? undefined : `Reference: ${args.reference}`,
    `Version: ${buildVersion()}`,
  ]
    .filter((line): line is string => line !== undefined)
    .join('\n\n');
}

/** Wires `CrashScreenView` to telemetry, the clipboard and recovery. */
export function CrashScreen(props: CrashScreenProps): JSX.Element {
  const env = useOptionalClientEnv();
  const title = useCrashTitle();
  const traceId = useCrashTrace(() => props.error);
  const copier = useCrashCopy((text) => props.copyError(text));
  const message = (): string =>
    props.error.message.trim() || String(props.error);
  const onReload = (): void => {
    if (env !== undefined) env.hardReload('/');
    else reloadApp();
  };
  return (
    <CrashScreenView
      recovery={crashRecovery(props.error)}
      message={message()}
      reference={traceId()}
      copyPhase={copier.phase()}
      onTryAgain={() => props.reset()}
      onGoToSpaces={() => props.goToSpaces(props.reset)}
      onReload={onReload}
      onReportBug={() => requestBugReport()}
      onCopy={() => {
        void copier.copy(
          crashCopyText({
            title: title(),
            message: message(),
            reference: traceId(),
          })
        );
      }}
    />
  );
}
