/**
 * `useSignInModalLifecycle` -- phase machine behind {@link SignInModal}.
 *
 * Unlike a plain submit mutation, sign-in hands control to an external OAuth
 * flow that unloads the web page. So the loading state has to outlive the
 * trigger: we mark a durable pending flag, then resolve the outcome from the
 * local session token and/or auth port session once it settles (on this mount
 * for native flows, or on the next mount after the redirect on web).
 *
 * The `awaitingCallback` gate is load-bearing: while we are in `loading` but
 * the OAuth handoff has not produced a session yet, the snapshot still reads
 * "signed out". We only let the session watcher decide success/error after the
 * trigger has actually handed off (runner settled, or a pending marker was
 * found on mount).
 */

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
import { usePathname } from '@pkgs/ui-root-client-ts/app-router';
import { type Accessor, createEffect, createSignal, untrack } from 'solid-js';
import { useAuthClientPort } from './auth-client-provider';
import { useFreshAuthToken } from './use-fresh-auth-token';

export type SignInPhase = 'idle' | 'loading' | 'success' | 'error';

export type UseSignInModalLifecycleParams = {
  /** True once a non-stale pending marker is found on mount; resumes loading. */
  resumePending: Accessor<boolean>;
  /** Side-effect notified on failure (e.g. structured logging). */
  onError?: ((error: Error) => void) | undefined;
};

export type UseSignInModalLifecycleResult = {
  phase: Accessor<SignInPhase>;
  /** Populated only while `phase() === 'error'`; `null` for cancelled OAuth. */
  error: Accessor<Error | null>;
  /** Begin a sign-in. Marks pending, then runs the redirect trigger. */
  start: (runner: () => Promise<void>) => Promise<void>;
  /** Return to the provider picker (idle) and drop any captured error. */
  reset: () => void;
  /** Clear the pending marker and reset (success dismiss). */
  dismiss: () => void;
};

/** If OAuth resume never settles, clear the durable marker so refresh can recover. */
const RESUME_PENDING_TIMEOUT_MS = 12_000;

function useResumePendingEffect(args: {
  resumePending: Accessor<boolean>;
  /** True until the resumed attempt settles as signed in or failed. */
  awaitingCallback: Accessor<boolean>;
  /** True while `start()` is running on this page (pre-redirect). */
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
      // `markSignInPending` during start() flips resumePending on this same
      // page before Google loads — do not treat that as a completed OAuth
      // return.
      if (!resumePending || args.startInFlightRef.current) return;
      args.setPhase('loading');
      args.setAwaitingCallback(true);
      const timer = timers.setTimeout(() => {
        if (args.startInFlightRef.current) return;
        // Only an attempt still waiting can time out: one that already
        // settled keeps its outcome, and its marker until it is dismissed.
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

/**
 * Signed in on this device: the session is saved, which happens only once
 * the account is ready. The provider saying yes is not enough — until the
 * account is ready the device is still the guest it was.
 */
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
  // The provider said yes; keep "Signing in…" while the account gets ready.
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
  // Hydration can finish before the callback exchanges its code. A guest
  // snapshot is not cancellation: await the session/token or the existing
  // bounded resume timeout. Explicit provider failures still settle above.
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
      // Same-page redirect handoff: keep loading until the document unloads.
      if (args.startInFlightRef.current) return;

      // OAuth return: never leave the provider picker up once the session
      // exists.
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
    // Native AuthSession: runner only resolves after SSO finalize. Web
    // same-tab redirect never reaches here (`location.assign` + waitUntilUnload).
    // Stay loading until the account is ready; the outcome effect decides.
    args.startInFlightRef.current = false;
    args.setAwaitingCallback(true);
  };
}

export function useSignInModalLifecycle({
  resumePending,
  onError,
}: UseSignInModalLifecycleParams): UseSignInModalLifecycleResult {
  const store = useSecureStorageStore();
  const port = useAuthClientPort();
  const pathname = usePathname();
  const clock = useClock();
  const authState = createSubscriptionSignal(port.session);
  const localToken = useFreshAuthToken();
  const startInFlightRef = { current: false };
  // The marker found at mount seeds the first phase; the resume effect
  // follows every later change.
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
    pathname,
    now: () => clock.now(),
    startInFlightRef,
    onError,
    setAwaitingCallback,
    setError,
    setPhase,
  });

  const reset = () => {
    startInFlightRef.current = false;
    setPhase('idle');
    setError(null);
    setAwaitingCallback(false);
  };

  const dismiss = () => {
    void new SignInPendingStore(store).clear();
    reset();
  };

  return { phase, error, start, reset, dismiss };
}
