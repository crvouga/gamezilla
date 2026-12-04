import { AUTH_LINK_TICKET_TTL_MS } from '@pkgs/auth-inhouse-shared-ts/auth-constants';
import type { AuthErrorCode } from '@pkgs/auth-root-shared-ts/auth-error-code';
import { AUTH_ERROR } from '@pkgs/auth-root-shared-ts/auth-error-code';
import type {
  OauthProviderId,
  SignInMethodId,
} from '@pkgs/auth-root-shared-ts/sign-in-method';

import { runClient } from './actor';
import { expectOutcome, sessionUserOf, violate } from './checks';
import { expectedUserOf } from './client-flows';
import type { Prediction, SeenIdentity } from './model';
import {
  attachIdentity,
  endToken,
  endUserSessions,
  identitiesOf,
  identityKey,
  predictLink,
  refreshIdentity,
  startSession,
} from './model';
import type { ActorState, AuthSurface, ProviderAnswers } from './types';
import { providerVerdict, seenIdentity } from './world';

const TICKET_MARGIN_MS = 60_000;

function cachedTicket(
  s: AuthSurface,
  actor: ActorState,
  bearer: string | null
): boolean {
  const ticket = actor.ticket;
  return (
    ticket !== null &&
    bearer !== null &&
    ticket.bearer === bearer &&
    ticket.expiresAtMs - TICKET_MARGIN_MS > s.session.ports.clock.now()
  );
}

export async function prepareLinkFlow(
  s: AuthSurface,
  actor: ActorState
): Promise<void> {
  const bearer = await actor.bearerStore.read();
  const reused = cachedTicket(s, actor, bearer);
  await actor.port.prepareLink().catch(() => undefined);
  if (reused || bearer === null || !actor.online) return;
  if (expectedUserOf(s, actor) === null) return;
  actor.ticket = {
    bearer,
    expiresAtMs: s.session.ports.clock.now() + AUTH_LINK_TICKET_TTL_MS,
  };
}

function ticketVerdict(
  actor: ActorState,
  args: { readonly cached: boolean; readonly live: boolean }
): 'failed' | 'expired' | null {
  if (!actor.online) return 'failed';
  if (args.live) return null;
  return args.cached ? 'expired' : 'failed';
}

async function expectSwappedSession(
  s: AuthSurface,
  actor: ActorState,
  args: {
    readonly context: string;
    readonly userId: string;
    readonly previous: string | null;
  }
): Promise<void> {
  const { context, userId, previous } = args;
  if (previous !== null) endToken(s.model, previous);
  const user = await sessionUserOf(s, actor);
  const token = await actor.bearerStore.read();
  if (user !== userId || token === null) {
    violate(s, `${context}: now signed in as ${String(user)}`);
    return;
  }
  startSession(s.model, actor.id, {
    userId,
    token,
    nowMs: s.session.ports.clock.now(),
  });
}

type LinkProbe = {
  readonly userId: string | null;
  readonly previous: string | null;
  readonly bearer: string | null;
  readonly cached: boolean;
  readonly seen: SeenIdentity | null;
  readonly verdict: AuthErrorCode | null;
};

type LinkJudgement =
  | { readonly kind: 'refused'; readonly expected: LinkExpected }
  | {
      readonly kind: 'accepted';
      readonly userId: string;
      readonly seen: SeenIdentity;
    };

type LinkExpected = 'failed' | { readonly error: string };

async function probeLink(
  s: AuthSurface,
  actor: ActorState,
  provider: OauthProviderId,
  answers: ProviderAnswers
): Promise<LinkProbe> {
  const userId = expectedUserOf(s, actor);
  const previous = s.model.sessions.get(actor.id)?.token ?? null;
  const bearer = await actor.bearerStore.read();
  const cached = cachedTicket(s, actor, bearer);
  const seen = actor.online
    ? await seenIdentity(s.store, provider, answers)
    : null;
  const verdict = actor.online
    ? await providerVerdict(s.store, provider, answers, seen)
    : null;
  return { userId, previous, bearer, cached, seen, verdict };
}

function gateLink(
  actor: ActorState,
  probe: LinkProbe
): 'failed' | 'expired' | null {
  const gate =
    probe.bearer === null
      ? 'failed'
      : ticketVerdict(actor, {
          cached: probe.cached,
          live: probe.userId !== null,
        });
  if (probe.bearer !== null && (probe.cached || gate === null)) {
    actor.ticket = null;
  }
  return gate;
}

function judgeLink(actor: ActorState, probe: LinkProbe): LinkJudgement {
  const gate = gateLink(actor, probe);
  if (gate !== null || probe.userId === null) {
    return {
      kind: 'refused',
      expected: gate === 'expired' ? { error: AUTH_ERROR.expired } : 'failed',
    };
  }
  if (probe.verdict !== null || probe.seen === null) {
    return {
      kind: 'refused',
      expected: { error: probe.verdict ?? AUTH_ERROR.cancelled },
    };
  }
  return { kind: 'accepted', userId: probe.userId, seen: probe.seen };
}

function applyLink(
  s: AuthSurface,
  judgement: { readonly userId: string; readonly seen: SeenIdentity },
  prediction: Prediction
): void {
  if (prediction.kind === 'existing') {
    refreshIdentity(s.model, judgement.seen);
    return;
  }
  attachIdentity(s.model, judgement.userId, judgement.seen);
}

export async function linkFlow(
  s: AuthSurface,
  actor: ActorState,
  provider: OauthProviderId,
  answers: ProviderAnswers
): Promise<void> {
  const context = `${actor.id} link ${provider} as ${answers.email}`;
  actor.answers = answers;
  const probe = await probeLink(s, actor, provider, answers);
  const outcome = await runClient(actor, () =>
    actor.port.linkProvider(provider)
  );
  const judgement = judgeLink(actor, probe);
  if (judgement.kind === 'refused') {
    expectOutcome(s, context, outcome, judgement.expected);
    return;
  }
  const prediction = predictLink(s.model, judgement.userId, judgement.seen);
  if (prediction.kind === 'error') {
    expectOutcome(s, context, outcome, { error: prediction.code });
    return;
  }
  if (!expectOutcome(s, context, outcome, 'ok')) return;
  applyLink(s, judgement, prediction);
  await expectSwappedSession(s, actor, {
    context,
    userId: judgement.userId,
    previous: probe.previous,
  });
}

export async function unlinkFlow(
  s: AuthSurface,
  actor: ActorState,
  provider: SignInMethodId
): Promise<void> {
  const context = `${actor.id} unlink ${provider}`;
  const userId = expectedUserOf(s, actor);
  const outcome = await runClient(actor, () =>
    actor.port.unlinkProvider(provider)
  );
  if (!actor.online || userId === null) {
    expectOutcome(s, context, outcome, 'failed');
    return;
  }
  const mine = identitiesOf(s.model, userId);
  const target = mine.find((row) => row.provider === provider);
  if (target !== undefined && mine.length <= 1) {
    expectOutcome(s, context, outcome, { error: AUTH_ERROR.lastIdentity });
    return;
  }
  if (!expectOutcome(s, context, outcome, 'ok') || target === undefined) return;
  s.model.identities.delete(identityKey(target.provider, target.sub));
}

export async function signOutFlow(
  s: AuthSurface,
  actor: ActorState
): Promise<void> {
  const token = s.model.sessions.get(actor.id)?.token ?? null;
  const held = (await actor.bearerStore.read()) !== null;
  const outcome = await runClient(actor, () => actor.port.signOut());
  const reaches = actor.online || !held;
  expectOutcome(s, `${actor.id} sign out`, outcome, reaches ? 'ok' : 'failed');
  s.model.sessions.delete(actor.id);
  if (actor.online && token !== null) endToken(s.model, token);
}

export async function signOutEverywhereFlow(
  s: AuthSurface,
  actor: ActorState
): Promise<void> {
  const context = `${actor.id} sign out everywhere`;
  const userId = expectedUserOf(s, actor);
  const outcome = await runClient(actor, () => actor.port.signOutEverywhere());
  if (!actor.online || userId === null) {
    expectOutcome(s, context, outcome, 'failed');
    return;
  }
  if (expectOutcome(s, context, outcome, 'ok'))
    endUserSessions(s.model, userId);
}

export async function stealBearerFlow(
  s: AuthSurface,
  from: ActorState,
  to: ActorState
): Promise<void> {
  const bearer = await from.bearerStore.read();
  if (bearer === null) await to.bearerStore.clear();
  else await to.bearerStore.write(bearer);
  to.bearer = bearer;
  const session = s.model.sessions.get(from.id);
  if (session === undefined) s.model.sessions.delete(to.id);
  else s.model.sessions.set(to.id, { ...session });
}
