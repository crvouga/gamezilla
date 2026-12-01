# `@pkgs/notification-adapter-shared-ts`

The port every provider notification enters through. A webhook, a checkout
return, an identity provider's server-to-server event: each is a **hint** that
something may have changed at an authority, never the change itself. It can be
late, repeated, reordered, forged or never sent, so correctness never depends
on it. The audit of where the product stands is
[`docs/NOTIFICATION_INDEPENDENCE.md`](../../docs/NOTIFICATION_INDEPENDENCE.md).

## `defineNotificationRoute`

A route is three functions and two declarations:

- `read(receipt)` — verify and parse. It sees only the request, its raw body
  and its path parameters, and answers either a `hint` or an immediate `reply`
  (unverified, ignored, not configured).
- `reconcile(hint)` — the domain module's entry point (`Reconcile<Hint,
  Outcome>`). It is the only code that may re-read the authority and write.
  The route's handler calls nothing else.
- `reply(outcome)` — the response the provider sees.
- `source` — where the truth can be read without any notification: a
  `readableSource(AuthoritativeSource)` with `readAuthoritative(key)` and, when
  the authority can list what changed, `discover(cursor)` pages; or, when the
  authority offers no read at all, `push-only` naming the gap that leaves.
- `name`, and an optional `observe` for metrics.

The handler receives no database client, transaction, mutation or publisher:
the types give it none, and `lint` refuses an adapter file that reaches for
one.

`defineInteractiveReturn(reason, handler)` marks a route shaped like a
notification whose result a person's browser carries and shows them (an OAuth
return): nothing waits on its delivery, because the person retries.

## What enforces it

- `libs/tools-harness-ts/scripts/notification-independence.ts`, in every
  package's `lint`: a file calling `defineNotificationRoute` imports no SQL
  client, repository, mutation, outbox or publisher, names no
  `getSqlClient` / `transaction` / `notifyUser`, writes no table and holds no
  timer, `waitUntil`, fire-and-forget promise or module-level queue; a request
  handler defers nothing it does not cancel; a route whose path has a
  `callback`, `webhook`, `hook`, `ipn`, `notify` or `return` segment is
  registered through this port.
- `auditNotificationRoutes(app.routes)`, run over the composed API
  (`apps/product-api-ts/tests/notification-routes.test.ts`) and the IdP app
  (`pkgs/auth-inhouse-server-ts/tests/notification-routes.test.ts`): every
  notification-shaped route carries a declaration with a reconcile entry point
  and a source, and the declared set is pinned, so a new integration or a new
  push-only source is a visible change.
- `describeAuthoritativeSourceContract` (`authoritative-source-contract`): an
  authority reads a present fact, reads an absent one as `null`, reads
  repeatably, throws rather than answering `null` when unreachable, and, when
  it declares `discover`, pages to an end and finds every present fact once.
  `describeMembershipSourceContract` (`@pkgs/billing-root-harness-ts`) runs
  it over `membershipSource` in every billing provider's contract test, beside
  `describeMembershipBillingContract`, including paginated discovery
  (`discovers: true`) through the membership port's `listLiveMemberships`.

Path matching is by segment, so the product's own `/notifications` inbox is not
mistaken for a provider's. The shape check cannot see a provider route whose
path names none of those segments (`/auth/apple/notifications` is one): such a
route is held only by its declaration and the pinned set, so give a new
provider route a `callback` or `webhook` segment.
