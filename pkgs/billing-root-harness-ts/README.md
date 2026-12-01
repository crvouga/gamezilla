# `@pkgs/billing-root-harness-ts`

`describeMembershipSourceContract(open)` runs the generic
[authoritative source contract](../notification-adapter-shared-ts/README.md)
over a billing provider's `membershipSource`: a live membership reads back
without any notification, a customer with none reads `null`, reads repeat, and
an unreachable provider throws. Every provider harness runs it beside
`describeMembershipBillingContract`, with the same harness. The source
discovers (`discovers: true`): it pages through each configured provider's
`listLiveMemberships` in turn and finds every live membership's customer once.
