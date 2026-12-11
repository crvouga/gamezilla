import { i18n } from '@libs/app-root-shared-ts/i18n-boot';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { createLogger, type Logger } from '@pkgs/logger-shared-ts/logger';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import type { JSX } from '@solidjs/web';
import { createMemo, Errored, onSettled } from 'solid-js';
import { OpeningContent } from './browser-opening';
import { CrashScreen } from './crash-screen';

type RecoveryProps = {
  readonly copyError: (text: string) => Promise<void>;
  /** The way out of a screen that crashes again on Try again. */
  readonly goToSpaces: (reset: () => void) => void;
};

function announceCrash(error: Error, logger: Logger): void {
  try {
    const event = new CustomEvent('product-crash', {
      detail: error,
    });
    document.dispatchEvent(event);
  } catch (announceFailure: unknown) {
    logger.error('crash could not be announced', {
      error:
        announceFailure instanceof Error
          ? announceFailure.message
          : String(announceFailure),
    });
  }
}

function CrashRecovery(
  props: RecoveryProps & {
    readonly error: unknown;
    readonly reset: () => void;
  }
): JSX.Element {
  const normalized = createMemo(() =>
    props.error instanceof Error ? props.error : new Error(String(props.error))
  );
  const logger = createLogger({
    name: 'root-error-boundary',
    now: useClock().now,
  });
  onSettled(() => announceCrash(normalized(), logger));
  return (
    <OpeningContent>
      <ToastProvider>
        <CrashScreen
          error={normalized()}
          reset={props.reset}
          goToSpaces={props.goToSpaces}
          copyError={props.copyError}
        />
      </ToastProvider>
    </OpeningContent>
  );
}

export function RootErrorBoundary(
  props: RecoveryProps & { readonly children: JSX.Element }
): JSX.Element {
  return (
    <Errored
      fallback={(error, reset) => (
        <I18nProvider i18n={i18n}>
          <CrashRecovery
            error={error()}
            reset={reset}
            goToSpaces={props.goToSpaces}
            copyError={props.copyError}
          />
        </I18nProvider>
      )}
    >
      {props.children}
    </Errored>
  );
}
