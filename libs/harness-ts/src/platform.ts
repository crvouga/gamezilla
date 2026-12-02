import { expect } from 'bun:test';

import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import type { Action, Read } from '@pkgs/harness-root-shared-ts/effect';
import { ActionNotEnabled } from '@pkgs/harness-root-shared-ts/probe';
import {
  partition,
  refreshActorConnection,
  refreshActorQueries,
  restartApp,
  restoreNetwork,
} from './actions';
import {
  claimActorUsername,
  returnToTabs,
  signInAsked,
  signInWithGoogle,
  signInWithGoogleAsAccount,
  signOut,
} from './auth-actions';
import { Given, Then, When } from './define';
import type { ProductHarness } from './harness';
import { accountIdOf, signedInAccountOf } from './identity';
import { connectionMissing } from './network-notices';
import { caps } from './observations';
import { otherDevice } from './other-device';
import type { Actor } from './parameter-types';
import { createSlot } from './process-state';
import { backToTabs, focusActor, openAccount } from './shell-actions';
import type { HarnessWorld } from './spec-world';
import { remember, rememberGuest, signedInAccountKey } from './spec-world';

const SECOND_MS = 1_000;

type PhoneOfflineHook = (w: HarnessWorld, actor: Actor) => Promise<void>;
const phoneOfflineHook = createSlot<PhoneOfflineHook>();

export function setPhoneOfflineHook(hook: PhoneOfflineHook): void {
  phoneOfflineHook.set(hook);
}

export async function notePhoneOffline(
  w: HarnessWorld,
  actor: Actor
): Promise<void> {
  const hook = phoneOfflineHook.get();
  if (hook !== null) await hook(w, actor);
}

export { otherDevice };

// The cut only applies actions and reads the capability list, so any run that
// offers those two operations can carry it.
type ConnectionRun = {
  readonly apply: <A extends unknown[]>(
    action: Action<ProductHarness, A>,
    ...args: NoInfer<A | []>
  ) => Promise<void>;
  readonly read: (
    read: Read<ProductHarness, [], string[]>
  ) => Promise<string[]>;
};

export async function cutConnection(
  w: { readonly s: ConnectionRun },
  actor: string
): Promise<void> {
  const refused = await w.s.apply(partition, actor).then(
    () => false,
    (error: unknown) => {
      if (error instanceof ActionNotEnabled) return true;
      throw error;
    }
  );
  if (refused) throw hostLimit('this host cannot cut the connection');
  if (!(await w.s.read(caps)).includes('partition')) return;
  await w.s.apply(refreshActorConnection, actor);
  await w.s.apply(refreshActorQueries, actor);
}

async function signIn(w: HarnessWorld, actor: Actor): Promise<void> {
  await w.s.apply(signInWithGoogle, actor);
  await w.s.apply(claimActorUsername, actor);
  await w.s.apply(backToTabs, actor);
}

Given('{actor} is signed in', async (w, actor: Actor) => {
  await signIn(w, actor);
});

Given('{actor} and {actor} are signed in', async (w, a: Actor, b: Actor) => {
  await signIn(w, a);
  await signIn(w, b);
});

Given('{actor} is a guest', async (w, actor: Actor) => {
  rememberGuest(w, actor);
  await w.s.apply(focusActor, actor);
});

Given(
  '{actor} and {actor} are guests',
  async (w, first: Actor, second: Actor) => {
    rememberGuest(w, first);
    rememberGuest(w, second);
    await w.s.apply(focusActor, first);
    await w.s.apply(focusActor, second);
    await w.s.apply(focusActor, first);
  }
);

Given('{actor} is signed in with Google', async (w, actor: Actor) => {
  await w.s.apply(signInWithGoogle, actor);
  const account = await w.s.read(signedInAccountOf, actor);
  if (account === null) throw new Error(`${actor} did not sign in`);
  remember(w, signedInAccountKey(actor), account);
});

When('{actor} signs in with Google', async (w, actor: Actor) => {
  await w.s.apply(signInWithGoogle, actor);
});

Then('{actor} has a signed-in account', async (w, actor: Actor) => {
  const account = await w.s.read(signedInAccountOf, actor);
  expect(account).not.toBeNull();
});

Then('{actor} (still )has no account', async (w, actor: Actor) => {
  expect(await w.s.read(accountIdOf, actor)).toBeNull();
});

Then('{actor} is asked to sign in', async (w, actor: Actor) => {
  expect(await w.s.read(signInAsked, actor)).toBe(true);
});

Then(
  '{actor} is asked to sign in within {int} seconds',
  async (w, actor: Actor, seconds: number) => {
    await w.s.until((harness) => signInAsked(harness, actor), {
      maxMs: seconds * SECOND_MS,
    });
  }
);

Given(
  '{actor} is also signed in on another device',
  async (w, actor: Actor) => {
    const offline = await w.s.read((s) =>
      s.session.network
        .partitions()
        .some((pair) => pair[0] === actor || pair[1] === actor)
    );
    if (!offline && (await w.s.read(signedInAccountOf, actor)) === null) {
      await w.s.apply(signInWithGoogle, actor);
    }
    await w.s.apply(signInWithGoogleAsAccount, otherDevice(actor), actor);
    await w.s.apply(returnToTabs, otherDevice(actor));
  }
);

Given('{actor} has signed out', async (w, actor: Actor) => {
  await w.s.apply(openAccount, actor);
  await w.s.apply(signOut, actor);
});

Given('{actor} is offline', async (w, actor: Actor) => {
  await cutConnection(w, actor);
});

Given('{actor} and {actor} are offline', async (w, a: Actor, b: Actor) => {
  await cutConnection(w, a);
  await cutConnection(w, b);
});

When('{actor} loses the connection', async (w, actor: Actor) => {
  await cutConnection(w, actor);
});

Given('the connection has come back', async (w) => {
  await w.s.apply(restoreNetwork);
});

When('the connection comes back', async (w) => {
  await w.s.apply(restoreNetwork);
});

Given('{actor} has closed and reopened the app', async (w, actor: Actor) => {
  await w.s.apply(restartApp, actor);
});

Given(
  '{actor} and {actor} have closed and reopened the app',
  async (w, a: Actor, b: Actor) => {
    await w.s.apply(restartApp, a);
    await w.s.apply(restartApp, b);
  }
);

When('{actor} closes and reopens the app', async (w, actor: Actor) => {
  await w.s.apply(restartApp, actor);
});

Then(
  '{actor} is told the connection is missing within {int} seconds',
  async (w, actor: Actor, seconds: number) => {
    await w.s.until((s) => connectionMissing(s, actor), {
      maxMs: seconds * 1_000,
    });
  }
);
