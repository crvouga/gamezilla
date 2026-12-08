import {
  authSessionError,
  isAuthSessionSignedIn,
} from '@libs/auth-shared-ts/session-snapshot';
import {
  resolveSignInReturnHref,
  SignInPendingStore,
} from '@libs/auth-shared-ts/sign-in-pending-parse';
import type { AuthSessionState } from '@pkgs/auth-root-shared-ts/auth-session-state';
import { useClock, useTimers } from '@pkgs/clock-client-ts/solid';
import { useSecureStorageStore } from '@pkgs/secure-storage-root-client-ts/solid';
import type { SecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import {
  useOptionalRouter,
  usePathname,
} from '@pkgs/ui-root-client-ts/app-router';
import { type Accessor, createEffect, createSignal, untrack } from 'solid-js';
import { useAuthClientPort } from './auth-client-provider';
import { useFreshAuthToken } from './use-fresh-auth-token';

export type SignInPhase = 'idle' | 'loading' | 'success' | 'error';

export type UseSignInModalLifecycleParams = {
  resumePending: Accessor<boolean>;
  onError?: ((error: Error) => void) | undefined;
};

export type UseSignInModalLifecycleResult = {
  phase: Accessor<SignInPhase>;
  error: Accessor<Error | null>;
  start: (runner: () => Promise<void>) => Promise<void>;
  reset: () => void;
  dismiss: () => void;
};

const RESUME_PENDING_TIMEOUT_MS = 12_000;

function useResumePendingEffect(args: {
  resumePending: Accessor<boolean>;
  awaitingCallback: Accessor<boolean>;
  startInFlightRef: { current: boolean };
  store: SecureStorageStore;
  setPhase: (phase: SignInPhase) => void;
  setAwaitingCallback: (value: boolean) => void;
  setError: (error: Error | null) => void;
}): void {
  const timers = useTimers();
  createEffect(
    () => args.resumePending(),
    (resumePending) => {
      if (!resumePending || args.startInFlightRef.current) return;
      args.setPhase('loading');
      args.setAwaitingCallback(true);
      const timer = timers.setTimeout(() => {
        if (args.startInFlightRef.current) return;
        if (!args.awaitingCallback()) return;
        void new SignInPendingStore(args.store).clear();
        args.setAwaitingCallback(false);
        args.setError(new Error('Sign-in timed out. Please try again.'));
        args.setPhase('error');
      }, RESUME_PENDING_TIMEOUT_MS);
      return () => timers.clearTimeout(timer);
    }
  );
}

function isSignedInHere(localToken: string | null): boolean {
  return localToken !== null;
}

function resolveSignInOutcome(args: {
  authState: AuthSessionState;
  localToken: string | null;
  store: SecureStorageStore;
  onError: ((error: Error) => void) | undefined;
  setAwaitingCallback: (value: boolean) => void;
  setError: (error: Error | null) => void;
  setPhase: (phase: SignInPhase) => void;
}): void {
  if (isSignedInHere(args.localToken)) {
    args.setAwaitingCallback(false);
    args.setPhase('success');
    return;
  }
  if (isAuthSessionSignedIn(args.authState)) return;
  const err = authSessionError(args.authState);
  if (err !== null) {
    args.setAwaitingCallback(false);
    void new SignInPendingStore(args.store).clear();
    args.onError?.(err);
    args.setError(err);
    args.setPhase('error');
    return;
  }
}

function useSignInOutcomeEffect(args: {
  phase: Accessor<SignInPhase>;
  awaitingCallback: Accessor<boolean>;
  resumePending: Accessor<boolean>;
  startInFlightRef: { current: boolean };
  authState: Accessor<AuthSessionState>;
  localToken: Accessor<string | null>;
  store: SecureStorageStore;
  onError: ((error: Error) => void) | undefined;
  setAwaitingCallback: (value: boolean) => void;
  setError: (error: Error | null) => void;
  setPhase: (phase: SignInPhase) => void;
}): void {
  createEffect(
    () => ({
      authState: args.authState(),
      localToken: args.localToken(),
      resumePending: args.resumePending(),
      phase: args.phase(),
      awaitingCallback: args.awaitingCallback(),
    }),
    ({ authState, localToken, resumePending, phase, awaitingCallback }) => {
      if (!authState.isHydrated && localToken === null) return;
      if (args.startInFlightRef.current) return;

      if (resumePending && isSignedInHere(localToken) && phase !== 'success') {
        args.setAwaitingCallback(false);
        args.setPhase('success');
        return;
      }

      if (phase !== 'loading' || !awaitingCallback) return;
      resolveSignInOutcome({
        authState,
        localToken,
        store: args.store,
        onError: args.onError,
        setAwaitingCallback: args.setAwaitingCallback,
        setError: args.setError,
        setPhase: args.setPhase,
      });
    }
  );
}

function createSignInStart(args: {
  store: SecureStorageStore;
  pathname: Accessor<string>;
  now: () => number;
  startInFlightRef: { current: boolean };
  onError: ((error: Error) => void) | undefined;
  setAwaitingCallback: (value: boolean) => void;
  setError: (error: Error | null) => void;
  setPhase: (phase: SignInPhase) => void;
}): (runner: () => Promise<void>) => Promise<void> {
  return async (runner: () => Promise<void>): Promise<void> => {
    args.setError(null);
    args.setPhase('loading');
    args.startInFlightRef.current = true;
    const returnHref = resolveSignInReturnHref(args.pathname());
    try {
      void new SignInPendingStore(args.store).mark(args.now, {
        ...(returnHref !== undefined ? { returnHref } : {}),
      });
      await runner();
    } catch (e) {
      args.startInFlightRef.current = false;
      await new SignInPendingStore(args.store).clear();
      const err = e instanceof Error ? e : new Error(String(e));
      args.onError?.(err);
      args.setError(err);
      args.setPhase('error');
      return;
    }
    args.startInFlightRef.current = false;
    args.setAwaitingCallback(true);
  };
}

function createLifecycleControls(args: {
  store: SecureStorageStore;
  startInFlightRef: { current: boolean };
  setPhase: (phase: SignInPhase) => void;
  setError: (error: Error | null) => void;
  setAwaitingCallback: (value: boolean) => void;
}): Pick<UseSignInModalLifecycleResult, 'reset' | 'dismiss'> {
  const reset = () => {
    args.startInFlightRef.current = false;
    args.setPhase('idle');
    args.setError(null);
    args.setAwaitingCallback(false);
  };

  const dismiss = () => {
    void new SignInPendingStore(args.store).clear();
    reset();
  };

  return { reset, dismiss };
}

export function useSignInModalLifecycle({
  resumePending,
  onError,
}: UseSignInModalLifecycleParams): UseSignInModalLifecycleResult {
  const store = useSecureStorageStore();
  const port = useAuthClientPort();
  const router = useOptionalRouter();
  const pathname = usePathname();
  const clock = useClock();
  const authState = createSubscriptionSignal(port.session);
  const localToken = useFreshAuthToken();
  const startInFlightRef = { current: false };
  const resumedAtMount = untrack(resumePending);
  const [phase, setPhase] = createSignal<SignInPhase>(
    resumedAtMount ? 'loading' : 'idle'
  );
  const [error, setError] = createSignal<Error | null>(null);
  const [awaitingCallback, setAwaitingCallback] = createSignal(resumedAtMount);

  useResumePendingEffect({
    resumePending,
    awaitingCallback,
    startInFlightRef,
    store,
    setPhase,
    setAwaitingCallback,
    setError,
  });
  useSignInOutcomeEffect({
    phase,
    awaitingCallback,
    resumePending,
    startInFlightRef,
    authState,
    localToken,
    store,
    onError,
    setAwaitingCallback,
    setError,
    setPhase,
  });

  const start = createSignInStart({
    store,
    pathname: () => router?.currentHref?.() ?? pathname(),
    now: () => clock.now(),
    startInFlightRef,
    onError,
    setAwaitingCallback,
    setError,
    setPhase,
  });

  const controls = createLifecycleControls({
    store,
    startInFlightRef,
    setPhase,
    setError,
    setAwaitingCallback,
  });

  return { phase, error, start, ...controls };
}
