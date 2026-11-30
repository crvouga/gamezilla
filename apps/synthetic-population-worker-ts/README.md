# Synthetic Population Worker

The product contract is in [the Synthetic Population specifications](../../specs/synthetic-population/).
The Worker mounts the product's full SolidJS client and reuses the existing UI Driver.
Each Synthetic User runs in its own Bun realm, signs in through the ordinary
sign-in surface, and uses normal space, matchmaking and chess controls.
The browser Driver remains available in the same executable specifications.

Synthetic Users sign in with an emailed link, and they are the only accounts
that can. Their addresses live under `synthetic.<namespace>.invalid`, a domain no
mail server can exist for, and the auth service is given one place to send
links: the population's internal inbox (`population_sign_in_mail`). It accepts
those addresses only, for a user a worker is running right now, and nothing is
ever sent anywhere, in every environment including production. A person can
never be mailed a link, and "Continue with email" is rendered only by this
Worker's application host (`ClientEnv.emailSignIn`), never by the apps people
use. The Driver can only tap and type, so a user asks for a link, the process
holding its Worker Lease takes the newest unexpired link over the control plane
(`POST /api/synthetic-population-worker/take-sign-in-link`), and the user
pastes it into the form. A link is handed out once: taking it soft-deletes the
mail and erases the link from the row. No administrative RPC, sync scope or
DOM inspection reads the inbox, and links are redacted from every recorded
action, diagnostic and inspection.

PostgreSQL owns persistent identities, configuration, Worker Leases and recovery
references. Lease generations fence sessions and mutations; the existing room
service owns matchmaking and games. Recovery rebuilds the client and reconciles
its active match. It cannot preserve a terminated process's network connections.
The nested Hono RPC control plane and the lazy Synthetic Population panel
(`/admin/observatory/synthetic-users`, inside the User Observatory) use the
existing declarative permission system. DOM inspection reads the selected
live instance on demand and redacts sensitive fields. Replay covers recorded
Decision Policy inputs; it does not replay uncontrolled external services.

Run the complete local stack with `bun run dev --synthetic-population-workers 2`.
The stack creates local coordination secrets and connects workers to its local
API. `--synthetic-population-workers 0` disables the sidecars. This executable
runs only in local development and automated tests. Production has no synthetic
population process and no separate deployment for it. Persistent records from
past production sessions remain in Postgres. The app deploys as one Cloudflare
Worker through [Release](../../.github/workflows/deploy.yml).

Automated verification is `bun verify`. The sub's focused gates are the
`test`, `tc` and `lint` scripts in its shared/server packages, `test:spec` in
`@libs/synthetic-population-harness-ts`, and `test` in
`@apps/synthetic-population-worker-ts`. Native realm tests cover session replacement,
lease fencing, lost move acknowledgements and shutdown. Metrics use the existing
OTLP collector with bounded labels; instance identities remain resource attributes.

[Measured capacity and its limits](PERFORMANCE.md) describe the local Bun tool.
