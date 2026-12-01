# `@pkgs/billing-root-harness-ts`

`describeMembershipSourceContract(open)` runs the generic
[authoritative source contract](../notification-adapter-shared-ts/README.md)
over a billing provider's `membershipSource`: a live membership reads back
without any notification, a customer with none reads `null`, reads repeat, and
an unreachable provider throws. Every provider harness runs it beside
`describeMembershipBillingContract`, with the same harness. Paginated discovery
joins it (`discovers: true`) when the membership port gains it.
