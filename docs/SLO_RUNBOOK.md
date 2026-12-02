# SLO runbook

One section per service level objective, headed by its OpenSLO
`metadata.name` (the anchor every alert's `runbook_url` points at). Each
section says what the objective measures, where its target is defined, what
a breach means for people, and where to start. What the objectives promise is
in `specs/<context>/*.openslo.yaml`; how they are measured, generated and
routed is in
[`libs/observability-server-ts/README.md`](../libs/observability-server-ts/README.md#service-level-objectives);
the coverage matrix, decisions and known gaps are in
[`SLO_COVERAGE.md`](SLO_COVERAGE.md).

## Answering any alert

Start with `bun alerts` (only `gh` needed, no secret store). It reads the
newest Health run on `main` that checked the objectives (walking past newer
runs that yielded to a deploy, and saying which run it read and how old it
is) and prints one work item per failing objective per environment, id
`<env>:<slo>`: what is broken in plain words, the numbers (observed against
target over the window, burn rates, budget left), the objective file, the
owner and the section below, the evidence Health's `bun obs` query found with
CI's credentials (failing routes, error messages and example trace ids,
counted), commands to look further, and what proves it fixed. It also lists
the run's failing check jobs (`health:<env>`) with their failing scenarios and
log. `bun alerts --env prd` narrows to one environment; `--json` is for
agents. The same items are in the Health run's summary and its CI artifact
`health-alerts-<run id>`. Pick one item and work from it; a fix is proven when
`bun alerts` no longer lists the item after a Health run on `main`.

Every failure in Health's `health:objectives` log starts with
`[<env>] <objective file>:`, and its investigate command reads that
environment (`bun obs errors --since 1d --source prod --env dev`).

Every alert carries:

- `summary`: which objective (or source of evidence), how fast its budget is
  burning, and what share of the window's budget that burn spends;
- `budget_remaining`: the share of the 7-day error budget left;
- `logs_url` and `traces_url`: Explore already scoped to the environment's
  server error logs and failed traces over the alert's window;
- `runbook_url`: the section below;
- `investigate_command`: the `bun obs` command to start with;
- `slice`: for a rule judged slice by slice, the route group, check or probe
  that is failing. Each failing slice is its own alert, so one broken game or
  one failing route group pages on its own even while the total looks fine.

Its labels say how it was routed: `route` is `page` (Grafana IRM pages, only
production's tier 0 and 1), or `push` (normal IRM mobile notification); `tier`, `capability` and `slo` say what it defends.

1. Read `slice` for the failing route group, check, probe or platform: one
   failing slice inside a healthy total is the usual shape. `bun alerts`
   prints the objective's numbers; there are no hosted Grafana SLO
   dashboards (they cost more alert rules than the free plan allows).
2. Run `investigate_command`. `bun obs last --errors --source prod` reads the
   newest failures; `bun obs find <any id>` follows one.
3. If it began with a release, ship a revert or a fix through Release.
   Never write to a production database by hand.
4. The alert resolves by itself once its short window is clean.

### Mobile delivery

Grafana IRM (Incident Response Management) receives alerts and applies the
responder's notification rules. The configured stack and responder are in
[`global.tfvars.json`](../libs/infra-shared-ts/tofu/global.tfvars.json).
Infra applies routing, personal mobile rules, CI failure delivery and
independent probes. Health checks configuration drift; a clean drift check
alone does not establish delivery.

The responder must sign in to that stack in the Grafana mobile app, enable IRM
and allow notifications. Critical delivery also needs the phone's critical
notification permission. Follow [Grafana's mobile setup](https://grafana.com/docs/grafana-cloud/platform/mobile-app/get-started/).
Account lookup, provisioned rules and provider notification receipts are separate
evidence; no source check proves the phone received an alert.

### Failure counts

Counts alert independently of burn ratios and traffic volume. One real failure
pushes; three in five minutes page. One failed scheduled Health check notifies
at the next evaluation. Start with the alert's exact window and command.
A large healthy denominator must not suppress an individual failure.

### Error budget spent

`<objective>: error budget spent over 7d` pushes when the bad events over the
objective's whole seven-day window already exceed what its target allows,
slice by slice. It needs no traffic floor, so it is the alert that fires when
too few people used the app for a burn rate to mean anything: at 95% with
twenty cold launches in a week, the second slow one. It resolves as the bad
events age out of the window or good ones outnumber them. Start with the
alert's slice and the objective's section below.

### Integrity violations

A 100% objective has no error budget. Any observed violation pages without a
hold or traffic floor. Contain the affected action, preserve evidence and use
the linked objective runbook. A clean five-minute alert window resolves the
active notification; it does not erase the historical readiness breach.

### "A certificate people are shown expires within …"

The certificate Synthetic Monitoring was shown for the app, the API or the
broker expires within 14 days (push) or 3 days (page). See the README's
[certificate runbook](../libs/observability-server-ts/README.md#a-certificate-people-are-shown-expires).

### Record both opening checks for review

Run the hosted diagnostic on the branch under review. Each dispatch builds the production web app and runs the same first-visit and returning-visit checks used by Release. Every dispatch records fresh measurements.

```sh
gh workflow run verify-nightly.yml --ref <branch> -f group=browser -f browser-journey=boot-time
```

Download the run’s `verify-nightly-browser-<run-id>-1` artifact. Each `opening-*/steps` directory contains an MP4 and its `measurement.json`. Chrome records the viewport at presentation time. The check starts its clock at navigation and stops it when Settings is visible after a real click. It keeps watching through the app handoff. The video plays at actual speed and holds the final frame for one second. Use the JSON for the verdict.

## first-opening-is-immediately-usable

Open the Health browser evidence for `journeys.first-opening`. Inspect the navigation time, the first visible control, what happened when the check selected Settings, and whether that choice survived startup. Check document response latency if the initial controls appeared late. If a loading indicator appeared later, inspect the handoff to the app and its local database. [Opening objectives](../specs/journeys/using-the-tabs.openslo.yaml)

## reopening-is-immediately-usable

Open the Health browser evidence for `journeys.reopening` and `journeys.every-screen-opening`. The checks use a device that has already opened the app; the second reopens every screen of the app and fails for any that moved. Compare the first-opening result from the same run, then inspect service-worker navigation, restoration of local settings and the handoff to the selected screen. [Opening objectives](../specs/journeys/using-the-tabs.openslo.yaml)

## the-app-is-always-reachable

**Measures.** Grafana Synthetic Monitoring opens `https://www.<host>/` (it
must show the app's own page, fetched fresh past any edge cache) and
`https://api.<host>/api/health/ready` (it must answer `"status":"pass"`,
which needs the database to answer) every minute in production, every hour
elsewhere, from Oregon. The share of one-minute slices in which every check
passed.

**Target and window:** [the-app-is-always-reachable](../specs/runtime/always-reachable.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** People cannot open the app, or the API cannot reach what
people saved.

**First steps.** The alert's `slice` names the job. `app-shell-<env>`
alone: the web client release or Cloudflare in front of it.
`api-ready-<env>` alone: the API Worker (`bun obs platform --service
<worker-name>`) or the database (the readiness answer names the failing
check and its time). Both: DNS, TLS or Cloudflare. The fast burn holds six
minutes before it pages, so a lone flaky probe does not page.

## the-app-opens-quickly

**Measures.** The same minute checks, by how long each took end to end
(DNS, connect, TLS, request, answer; `probe_duration_seconds`): the share of
minutes in which every check finished within 1 s.

**Target and window:** [the-app-opens-quickly](../specs/runtime/always-reachable.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Opening the app is slow for people, before their own
requests are many enough to show it.

**First steps.** The `slice` names the check. Readiness slow while the
shell is quick: the Worker or the database (`bun obs slow --source prod`).
Both slow: DNS, TLS or the edge.

## the-app-never-hangs-on-opening

**Measures.** The same, within 2.5 s.

**Target and window:** [the-app-never-hangs-on-opening](../specs/runtime/always-reachable.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Opening the app hangs for people.

**First steps.** As above.

## the-app-answers-people

**Measures.** The Health run's `runtime.reaching-the-app` and
`runtime.serving-people` checks: the share of checked hours in which both
passed.

**Target and window:** [the-app-answers-people](../specs/runtime/availability.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** In several recent runs the team could not open the app or
the app did not answer it like a person.

**First steps.** The failing Health run's log names the scenario; `bun
health` dispatches a fresh run and blocks on its verdict.

## people-can-sign-in

**Measures.** The Health run's `auth.sign-in` check, by the hour.

**Target and window:** [people-can-sign-in](../specs/auth/signing-in.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** A step of signing in with Google that the team can follow
from outside (offered, handed to Google with the way back, Google agreeing to
send people back, Google accepting the app's client id and secret where a
sign-in finishes, the person told whether it worked, the team's own account
signed in and still signed in when it comes back) failed in at least two runs
in a row (the page) or in more than 3% of the week's runs (the ticket). The
check never enters a real password: Google's acceptance is proven by redeeming
a code Google never issued (only `invalid_grant` passes), and the finished
sign-in uses the synthetic-monitor account's code in place of Google's answer,
then the web app's own client, cross-origin from the web origin.

**First steps.** The failing scenario names the cause. `invalid_client`,
`unauthorized_client` or `redirect_uri_mismatch` means Google refuses the
OAuth client: compare `WEB_CLIENT_GOOGLE_CLIENT_ID` / `_SECRET` with the
Google Cloud console, then the same run's `runtime.connected-services` check.
A refused preflight, origin or hidden `set-auth-token` is the API's CORS. Then
`bun obs last --errors --source prod` for `/api/auth` and `/api/identity`
failures, and the session route group in "Signing in is quick".

## people-can-host-and-join-spaces

**Measures.** The Health run's `spaces.spaces` check: people can host a
space and join it in this environment.

**Target and window:** [people-can-host-and-join-spaces](../specs/spaces/spaces-and-live-updates.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Creating or joining spaces fails for people.

**First steps.** The run's failing scenario; then "Changes are saved"
(creating a space is a save) and the sync slice of "The app serves people".

## live-updates-can-reach-everyone

**Measures.** The Health run's `spaces.live-updates` check: the app can pass
on what happens in a space to everyone in it, people's apps follow this
environment's spaces, and nobody can listen in with a well-known password.
Two players really seeing each other's moves is the multiplayer journey in
people-can-play-games-end-to-end.

**Target and window:** [live-updates-can-reach-everyone](../specs/spaces/spaces-and-live-updates.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Moves and changes do not reach other players live (they
may arrive on refresh), or do not persist.

**First steps.** "Live updates can connect" first (the Worker's live-update gateway), then
the `runtime.connected-services` check of the same run, then the Worker's
publishing errors in the logs. How long a move takes to reach the other
player has no measurement of its own yet (see the gaps in SLO_COVERAGE.md).

## live-updates-can-connect

**Measures.** Every ten minutes in production (hourly elsewhere) Synthetic
Monitoring (job `broker-<env>`) asks the API's live-update socket
(`https://<api host>/api/pubsub`) for the answer an app gets before it says
who it is (401, an `auth` error): DNS, TLS, the Worker and the pub/sub
gateway are up.

**Target and window:** [live-updates-can-connect](../specs/spaces/spaces-and-live-updates.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** People's apps cannot connect for live updates: nobody sees
anyone else's moves until they refresh, and maybe not then.

**First steps.** Live updates are the product Worker's own pub/sub hub
(`/api/pubsub`, the `PubSubHubDurableObject` Durable Object): check the
Worker's errors for `/api/pubsub` and `/api/pubsub/health`, then the latest
Release. A rollback (`deploy.yml` with `rollback=true`) rolls the hub back
with the Worker.

## people-can-play-games-end-to-end

**Measures.** Every critical journey (`specs/journeys/`) and every game's
own health check, each game a slice: the share of checked hours in which
all of them passed. A run counts bad when any game failed, and the Grafana
rules burn per game, so one broken game pages by itself.

**Target and window:** [people-can-play-games-end-to-end](../specs/journeys/game-journeys.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** At least one game cannot be found, played to the end, or
found again afterwards.

**First steps.** The dashboard's `app_synthetic_check` slice names the game.
`journeys.critical-journeys` runs only in production. The failing run keeps
its browser evidence as an artifact for production.

## the-app-serves-people

**Measures.** People's requests (route groups sync, session, room, billing,
media, app) the server answered without a 5xx. Machine traffic (health
probes, the synthetic population, telemetry uploads) is not counted. A 4xx
is a correct answer (a refusal, or a missing thing) and counts as good.

**Target and window:** [the-app-serves-people](../specs/runtime/request-success.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** People met failures.

**First steps.** The alert's `slice` (route group); `bun obs errors --since
1h --source prod`. Below 60 requests an hour the burn rates cannot judge, and
failure counts also alert: one failure pushes, three in five minutes
page.

## changes-are-saved

**Measures.** Server replays of queued writes (mutations: moves, space
changes, profile edits) that were decided (applied, duplicate or rejected by
the rules) rather than failing.

**Target and window:** [changes-are-saved](../specs/runtime/request-success.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Saves fail on the server side and are being retried.

**First steps.** `bun obs errors --source prod` for replay errors; the
database (`runtime.connected-services`).

## saves-and-loads-are-quick

**Measures.** Sync requests (`/api/query`, `/api/mutations`) answered within
0.5 s.

**Target and window:** [saves-and-loads-are-quick](../specs/runtime/request-speed.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Moves and changes feel sluggish for most people.

**First steps.** `bun obs slow --since 1h --source prod`: the slowest traces
and their SQL spans.

## saves-and-loads-never-stall

**Measures.** Sync requests answered within 1 s.

**Target and window:** [saves-and-loads-never-stall](../specs/runtime/request-speed.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Too many saves or loads exceed a second for the declared
objective.

**First steps.** As above; look for one query or one database round trip
dominating the slow traces.

## signing-in-is-quick

**Measures.** Session requests answered within 0.25 s.

**Target and window:** [signing-in-is-quick](../specs/runtime/request-speed.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Opening the app and staying signed in got slow.

**First steps.** `bun obs slow --source prod`; Google's sign-in is outside
the app (`runtime.connected-services`).

## signing-in-never-stalls

**Measures.** Session requests answered within 1 s.

**Target and window:** [signing-in-never-stalls](../specs/runtime/request-speed.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Some people wait over a second just to be signed in.

**First steps.** As above.

## the-app-never-leaves-people-waiting

**Measures.** Every request people wait on (sync, session, room, billing,
app) answered within 2.5 s.

**Target and window:** [the-app-never-leaves-people-waiting](../specs/runtime/request-speed.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** A visible share of requests hang.

**First steps.** The route-group slice, then `bun obs slow`.

## background-work-gets-done

**Measures.** Scheduled outbox drain rounds that finished (`app_outcome` =
`success`). The drain delivers notices, match steps, account erasure and
telemetry.

**Target and window:** [background-work-gets-done](../specs/runtime/background-work.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Notices arrive late and matches wait on their next step.

**First steps.** See the README's "Scheduled outbox drain keeps failing".
The historical missing-drain evidence is recorded in
[`SLO_COVERAGE.md`](SLO_COVERAGE.md); query current evidence before assessing
production.

## outside-services-answer

**Measures.** The Health run's `runtime.connected-services` (every outside
service the app relies on still lets the app use it) and
`runtime.stored-files` (an upload is kept, shown again and removed) checks,
by the hour.

**Target and window:** [outside-services-answer](../specs/runtime/outside-services.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** A dependency is failing or slow; the tier 0 objectives
will usually say what people feel.

**First steps.** The failing scenario names the service. Check that
provider's status page before changing anything here.

## people-can-pay

**Measures.** The Health run's `billing.payments` check (paying for Plus is
real only in production).

**Target and window:** [people-can-pay](../specs/billing/payments.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** People may not be able to upgrade, or not see what they
paid for.

**First steps.** The README's "Billing provider callbacks are being
refused"; the Stripe dashboard's webhook deliveries.

## a-fresh-copy-is-always-kept

**Measures.** The Health run's `runtime.data-copies` check: PlanetScale lists
a backup of production's `main` branch in state `success` that started within
the last 26 hours (PlanetScale backs a Postgres database up every 12 hours by
default; two missed backups in a row still leave one inside the window).

**Target and window:**
[a-fresh-copy-is-always-kept](../specs/runtime/data-copies.openslo.yaml).

**Breach means.** If the database were lost now, more than a day of people's
accounts, games and progress could not be brought back.

**First steps.** The database's Backups page in PlanetScale: a failed or
missing scheduled backup, a changed backup policy, or an exhausted plan. Then
the check's own failure in the Health run (`bun alerts`): a refused
PlanetScale token reads as a failed check too.

## the-latest-copy-can-be-brought-back

**Measures.** The Infra workflow's `infra-restore-drill` job, Mondays and
Thursdays: OpenTofu's `restore-drill` stack restores the newest successful
production backup to a separate branch, the drill compares it with
production (`libs/infra-server-ts/src/restore-drill.ts`), the branch is
destroyed whatever the verdict, and one `runtime.restoring-a-copy` result is
recorded.

**Target and window:**
[the-latest-copy-can-be-brought-back](../specs/runtime/data-copies.openslo.yaml).

**Breach means.** A backup exists but could not be shown to come back whole,
so it cannot be relied on in a disaster.

**First steps.** The failed run (`gh run list --workflow infra.yml --branch
main`): the restore step (the PlanetScale token lacks
`restore_production_branch_backup`, or the restore timed out), the check
step's list of problems (a missing table, a core table empty or larger than
production), or a "Remove the copy" step that failed, which leaves a branch
to delete. A silent drill (no result for five days) pushes through the
`restore-drills` evidence source.

## bug-reports-reach-the-team

**Measures.** The Health run's `feedback.receiving-bug-reports` check: the
environment's bug report intake, asked whether a bug report sent now would
become an issue.

**Target and window:** [bug-reports-reach-the-team](../specs/feedback/receiving-bug-reports.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Bug reports people send are not reaching the team's list
of work. They wait on each person's device and are sent again later, so
nothing is lost yet, but the team is not hearing about bugs.

**First steps.** Ask the intake itself, which names what is missing:
`curl https://<api>/api/bug-reports/health`. "is not set" or a refused
destination means the shared `GITHUB_ADMIN_TOKEN` (the Worker opens issues
with it, in the repository `libs/infra-shared-ts/tofu/global.tfvars.json`
names): `bun run secrets:seed -- --env prd --force GITHUB_ADMIN_TOKEN` checks a new token
against GitHub before storing it, and the next deploy pushes it. "storage is
unavailable" or "the attachment store is unreachable" is the environment's
bucket credentials. Otherwise check GitHub's status page.

## sent-bug-reports-are-decided

**Measures.** Every bug report a device sends to the live app
(`feedback.bug_report.sends`), by what became of it: taken, refused for good
(the daily limit, a send that is not from the app), or failed on the app's
side. Only `failed` is bad.

**Target and window:** [sent-bug-reports-are-decided](../specs/feedback/sending-bug-reports.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** People pressed send and were told the team cannot receive
bug reports yet. Their devices keep the bug report and send it again, so it
arrives late.

**First steps.** The same as [bug-reports-reach-the-team](#bug-reports-reach-the-team):
`curl https://<api>/api/bug-reports/health` names what is missing. The
Worker's logs carry `bug report not received` with the cause of each failed
send.

## sent-bug-reports-are-answered-quickly

**Measures.** How long the app took to answer each sent bug report
(`feedback.bug_report.send.duration`), from the send reaching it: storing
the screenshots and writing the bug report to the team's list of work.

**Target and window:** [sent-bug-reports-are-answered-quickly](../specs/feedback/sending-bug-reports.openslo.yaml).
The thresholds were set before any real send was measured; revisit them once
a month of sends exists.

**Breach means.** People wait on the sending notice longer than five
seconds.

**First steps.** Most of a send is two outside calls: the bucket and GitHub.
Check GitHub's status page and the bucket's latency before the app.

## sent-bug-reports-rarely-wait-long

**Measures.** The same durations, against ten seconds.

**Target and window:** [sent-bug-reports-rarely-wait-long](../specs/feedback/sending-bug-reports.openslo.yaml).

**Breach means.** Sends hang. The app gives GitHub eight seconds before it
gives up, so a send past ten is usually GitHub not answering.

**First steps.** As for [sent-bug-reports-are-answered-quickly](#sent-bug-reports-are-answered-quickly).

## the-team-can-see-what-happened

**Measures.** The Health run's `runtime.request-records`,
`runtime.declared-environment` and `profile.finding-a-person` checks.

**Target and window:** [the-team-can-see-what-happened](../specs/runtime/team-tools.openslo.yaml).
Use the declared objective and generated alert thresholds; historical baseline
measurements are not the reliability requirement.

**Breach means.** Request trails, the environment-matches-plan check or
finding a person's trouble are broken.

**First steps.** The failing scenario; `bun obs` itself is the tool under
test, so read Grafana Explore (`logs_url`) directly.

## the-app-starts-quickly

**Measures.** Each time a person opens the app when it was not already
running, the time from opening it until they can use the tabs. This is the
share usable within a second and a half. An opening that never becomes
usable counts against it. Device metric. Each launch is judged on the device
against the target and counted once as good, bad or unknown; unknown counts
as bad. Metric:
`app.experience.target{app_experience_target="cold-launch-fast"}`, sliced by
`app_platform`.

**Target and window:**
[the-app-starts-quickly](../specs/runtime/starting-the-app.openslo.yaml).

**Breach means.** Too few openings from cold that were usable within a
second and a half: for people it is no longer true that the app starts
quickly.

**First steps.** The boot path: `bun obs slow --since 1h --source prod` and
the startup spans; a new release that grew the bundle (compare
`startup-code-size`); the local database opening
(`saved-data-on-the-device-opens`).

## the-app-never-starts-slowly

**Measures.** The same openings from cold, counted by the share usable
within three seconds. Device metric. Each launch is judged on the device
against the target and counted once as good, bad or unknown; unknown counts
as bad. Metric:
`app.experience.target{app_experience_target="cold-launch-tail"}`, sliced by
`app_platform`.

**Target and window:**
[the-app-never-starts-slowly](../specs/runtime/starting-the-app.openslo.yaml).

**Breach means.** Too few openings from cold that were usable within three
seconds: for people it is no longer true that the app never starts slowly.

**First steps.** The boot path: `bun obs slow --since 1h --source prod` and
the startup spans; a new release that grew the bundle (compare
`startup-code-size`); the local database opening
(`saved-data-on-the-device-opens`).

## returning-to-the-app-is-quick

**Measures.** Each time a person comes back to the app that already holds
their things on the device, the time until they can use it again. This is
the share usable within eight tenths of a second. Device metric. Each launch
is judged on the device against the target and counted once as good, bad or
unknown; unknown counts as bad. Metric:
`app.experience.target{app_experience_target="relaunch-fast"}`, sliced by
`app_platform`.

**Target and window:**
[returning-to-the-app-is-quick](../specs/runtime/starting-the-app.openslo.yaml).

**Breach means.** Too few returns to the app that were usable within eight
tenths of a second: for people it is no longer true that returning to the
app is quick.

**First steps.** Work done on return before the tabs answer: reading the
local database, catching up with the app. `bun obs slow --since 1h --source
prod`.

## returning-to-the-app-never-stalls

**Measures.** The same returns to the app, counted by the share usable
within a second and a half. Device metric. Each launch is judged on the
device against the target and counted once as good, bad or unknown; unknown
counts as bad. Metric:
`app.experience.target{app_experience_target="relaunch-tail"}`, sliced by
`app_platform`.

**Target and window:**
[returning-to-the-app-never-stalls](../specs/runtime/starting-the-app.openslo.yaml).

**Breach means.** Too few returns to the app that were usable within a
second and a half: for people it is no longer true that returning to the app
never stalls.

**First steps.** Work done on return before the tabs answer: reading the
local database, catching up with the app. `bun obs slow --since 1h --source
prod`.

## something-shows-at-once

**Measures.** Each time a person opens the app from cold, the time until
anything of it shows on screen. This is the share that shows within a
second. Device metric. Each launch is judged on the device against the
target and counted once as good, bad or unknown; unknown counts as bad.
Metric: `app.experience.target{app_experience_target="first-paint-fast"}`,
sliced by `app_platform`.

**Target and window:**
[something-shows-at-once](../specs/runtime/starting-the-app.openslo.yaml).

**Breach means.** Too few openings from cold that showed something within a
second: for people it is no longer true that something shows as soon as the
app opens.

**First steps.** The HTML shell and the critical stylesheet: the opening
probes (`the-app-opens-quickly`) and a bundle grown by the last release.

## the-app-stays-light

**Measures.** Each time the app starts, how much it has to load before it
can be used. This is the share of startups that load no more than two
million bytes of the app itself. Device metric. Each launch is judged on the
device against the target and counted once as good, bad or unknown; unknown
counts as bad. Metric:
`app.experience.target{app_experience_target="startup-code-size"}`, sliced
by `app_platform`.

**Target and window:**
[the-app-stays-light](../specs/runtime/starting-the-app.openslo.yaml).

**Breach means.** Too few startups that loaded no more than two million
bytes of the app: for people it is no longer true that the app stays light
to start.

**First steps.** The last release's bundle: which chunk grew. Revert or
split the import that pulled it into startup.

## the-app-answers-instantly

**Measures.** Each time a person taps, clicks or presses a key, the time
until the screen shows the result. This is the share shown within fifty
thousandths of a second, which a person feels as instant. Device metric,
judged per event on the device. Metric:
`app.experience.target{app_experience_target="input-fast"}`, sliced by
`app_platform`.

**Target and window:**
[the-app-answers-instantly](../specs/runtime/responsive-screens.openslo.yaml).

**Breach means.** Too few taps, clicks and key presses whose result showed
within fifty thousandths of a second: for people it is no longer true that
the app answers taps and keys instantly.

**First steps.** Slow inputs are recorded as spans with the scripts that ran
(`interaction-timing.ts`): `bun obs slow --since 1h --source prod`, then the
long animation frames named on the span.

## the-app-never-feels-stuck

**Measures.** The same taps, clicks and key presses, counted by the share
shown within a fifth of a second. Slower than that feels broken. Device
metric, judged per event on the device. Metric:
`app.experience.target{app_experience_target="input-tail"}`, sliced by
`app_platform`.

**Target and window:**
[the-app-never-feels-stuck](../specs/runtime/responsive-screens.openslo.yaml).

**Breach means.** Too few taps, clicks and key presses whose result showed
within a fifth of a second: for people it is no longer true that the app
never feels stuck.

**First steps.** Slow inputs are recorded as spans with the scripts that ran
(`interaction-timing.ts`): `bun obs slow --since 1h --source prod`, then the
long animation frames named on the span.

## screens-open-quickly

**Measures.** Each time a person opens a screen, the time until what it
holds shows. This is the share shown within a tenth of a second. Device
metric, judged per event on the device. Metric:
`app.experience.target{app_experience_target="screen-open-fast"}`, sliced by
`app_platform`.

**Target and window:**
[screens-open-quickly](../specs/runtime/responsive-screens.openslo.yaml).

**Breach means.** Too few screens opened whose content showed within a tenth
of a second: for people it is no longer true that screens open quickly.

**First steps.** The screen named on the slowest spans: a query or
computation on the way to its first paint.

## screens-never-open-slowly

**Measures.** The same screens, counted by the share shown within three
tenths of a second. Device metric, judged per event on the device. Metric:
`app.experience.target{app_experience_target="screen-open-tail"}`, sliced by
`app_platform`.

**Target and window:**
[screens-never-open-slowly](../specs/runtime/responsive-screens.openslo.yaml).

**Breach means.** Too few screens opened whose content showed within three
tenths of a second: for people it is no longer true that screens never open
slowly.

**First steps.** The screen named on the slowest spans: a query or
computation on the way to its first paint.

## going-back-is-quick

**Measures.** Each time a person goes back to a screen they already visited,
the time until it shows again. This is the share shown within a tenth of a
second. Device metric, judged per event on the device. Metric:
`app.experience.target{app_experience_target="screen-return-fast"}`, sliced
by `app_platform`.

**Target and window:**
[going-back-is-quick](../specs/runtime/responsive-screens.openslo.yaml).

**Breach means.** Too few returns to a visited screen that showed within a
tenth of a second: for people it is no longer true that going back to a
screen is quick.

**First steps.** A screen that rebuilds on return instead of showing what it
had.

## resizing-stays-smooth

**Measures.** While a person resizes the window or turns their device, the
share of the screen's refreshes that come on time, at sixty a second. Device
metric, judged per event on the device. Metric:
`app.experience.target{app_experience_target="resize-frame"}`, sliced by
`app_platform`.

**Target and window:**
[resizing-stays-smooth](../specs/runtime/responsive-screens.openslo.yaml).

**Breach means.** Too few refreshes during resizing or turning that came on
time: for people it is no longer true that resizing and turning stay smooth.

**First steps.** Layout work during resize: a component measuring on every
frame.

## nothing-jumps-while-loading

**Measures.** Each visit to the app, whether what a person reads stayed
where it was while the rest loaded. This is the share of visits where
nothing jumped out from under them. Device metric, judged per event on the
device. Metric:
`app.experience.target{app_experience_target="layout-stable"}`, sliced by
`app_platform`.

**Target and window:**
[nothing-jumps-while-loading](../specs/runtime/responsive-screens.openslo.yaml).

**Breach means.** Too few visits in which nothing on screen jumped while
loading: for people it is no longer true that nothing jumps while loading.

**First steps.** Content without reserved space: images, late-loading lists,
fonts. The slice names the platform.

## the-app-does-not-crash

**Measures.** Each visit to the app, whether it ended without the app
breaking: no error screen and nothing failing that the app did not expect.
This is the share of visits without one. Device metric, judged per visit or
startup on the device. Metric:
`app.experience.target{app_experience_target="session-without-crash"}`,
sliced by `app_platform`.

**Target and window:**
[the-app-does-not-crash](../specs/runtime/healthy-devices.openslo.yaml).

**Breach means.** Too few visits in which the app did not break: for people
it is no longer true that the app does not crash.

**First steps.** `bun obs errors --since 1h --source prod` for
`client.error`; the release that introduced it. Revert first if it began
with a release.

## devices-reach-the-app

**Measures.** Each request a person's device makes to the app, whether it
came back with an answer, as the device sees it. It includes requests that
never reached the app at all, which the app's own counts cannot see. A
person being offline is not counted. Device metric, judged per visit or
startup on the device. Metric:
`app.experience.target{app_experience_target="device-request-success"}`,
sliced by `app_platform`.

**Target and window:**
[devices-reach-the-app](../specs/runtime/healthy-devices.openslo.yaml).

**Breach means.** Too few requests from people's devices that came back with
an answer: for people it is no longer true that people's devices reach the
app.

**First steps.** Compare with `the-app-serves-people`: if the server saw no
failures, the requests never arrived (DNS, TLS, the Worker route, a CORS
change).

## saved-data-on-the-device-opens

**Measures.** Each time the app starts, whether it could open what it keeps
on the person's device. Without it the person's offline play and unsent
changes are out of reach. Device metric, judged per visit or startup on the
device. Metric:
`app.experience.target{app_experience_target="local-database-opens"}`,
sliced by `app_platform`.

**Target and window:**
[saved-data-on-the-device-opens](../specs/runtime/healthy-devices.openslo.yaml).

**Breach means.** Too few startups that opened what the app keeps on the
device: for people it is no longer true that saved data on the device opens.

**First steps.** The device storage layer for the failing platform: a
migration of the local database in the last release, storage quota.

## the-app-stays-small-when-idle

**Measures.** Each time the app sits idle for five minutes, whether it uses
no more than one hundred and fifty million bytes of the device's memory.
Device metric, judged per visit or startup on the device. Metric:
`app.experience.target{app_experience_target="idle-memory"}`, sliced by
`app_platform`.

**Target and window:**
[the-app-stays-small-when-idle](../specs/runtime/healthy-devices.openslo.yaml).

**Breach means.** Too few idle spells in which the app used no more than its
memory budget: for people it is no longer true that the app stays small when
idle.

**First steps.** A leak: something retained across screens or a growing
cache. Compare releases.

## the-app-rests-when-idle

**Measures.** Each time the app sits idle for a minute, whether it kept the
device busy no more than one hundredth of that time, so it does not drain
the battery or warm the device. Device metric, judged per visit or startup
on the device. Metric:
`app.experience.target{app_experience_target="idle-quiet"}`, sliced by
`app_platform`.

**Target and window:**
[the-app-rests-when-idle](../specs/runtime/healthy-devices.openslo.yaml).

**Breach means.** Too few idle minutes in which the app kept the device busy
at most one hundredth of the time: for people it is no longer true that the
app rests when idle.

**First steps.** A timer or animation that keeps running while nothing
happens.

## own-changes-show-at-once

**Measures.** Each change a person makes, such as a move, the time until
their own device shows it. This is the share shown within fifty thousandths
of a second. Sync targets judged where the work happens: on the device
(cohort `foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="local-write-fast",app_sync_cohort="foreground"}`.

**Target and window:**
[own-changes-show-at-once](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few changes a person made that their own device showed
within fifty thousandths of a second: for people it is no longer true that a
person's own changes show at once.

**First steps.** Writes to the device's local database: a slow query or
trigger in the last release.

## own-changes-never-lag

**Measures.** The same changes, counted by the share shown within a tenth of
a second. Sync targets judged where the work happens: on the device (cohort
`foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="local-write-tail",app_sync_cohort="foreground"}`.

**Target and window:**
[own-changes-never-lag](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few changes a person made that their own device showed
within a tenth of a second: for people it is no longer true that a person's
own changes never lag.

**First steps.** Writes to the device's local database: a slow query or
trigger in the last release.

## loads-arrive-quickly

**Measures.** Each time a person's device brings their spaces, games and
changes up to date from the app, the time it takes as the device sees it.
This is the share within three tenths of a second. Sync targets judged where
the work happens: on the device (cohort `foreground`) or on the server
(cohort `server`). Metric:
`sync.work.target{app_sync_target="read-fast",app_sync_cohort="foreground"}`.

**Target and window:**
[loads-arrive-quickly](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few loads that arrived on the device within three
tenths of a second: for people it is no longer true that loads arrive on the
device quickly.

**First steps.** `/api/query` from the device's side: compare with
`saves-and-loads-are-quick` to tell server time from the network.

## loads-rarely-lag

**Measures.** The same loads, counted by the share within three quarters of
a second. Sync targets judged where the work happens: on the device (cohort
`foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="read-tail",app_sync_cohort="foreground"}`.

**Target and window:**
[loads-rarely-lag](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few loads that arrived on the device within three
quarters of a second: for people it is no longer true that loads rarely lag.

**First steps.** `/api/query` from the device's side: compare with
`saves-and-loads-are-quick` to tell server time from the network.

## loads-never-hang

**Measures.** The same loads, counted by the share within two seconds.
Longer than that, a person thinks the app is broken. Sync targets judged
where the work happens: on the device (cohort `foreground`) or on the server
(cohort `server`). Metric:
`sync.work.target{app_sync_target="read-deadline",app_sync_cohort="foreground"}`.

**Target and window:**
[loads-never-hang](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few loads that arrived on the device within two
seconds: for people it is no longer true that loads never hang.

**First steps.** `/api/query` from the device's side: compare with
`saves-and-loads-are-quick` to tell server time from the network.

## saves-are-confirmed-quickly

**Measures.** Each change a person's device sends to the app, the time until
the app confirms it, as the device sees it. This is the share confirmed
within three tenths of a second. Sync targets judged where the work happens:
on the device (cohort `foreground`) or on the server (cohort `server`).
Metric:
`sync.work.target{app_sync_target="write-fast",app_sync_cohort="foreground"}`.

**Target and window:**
[saves-are-confirmed-quickly](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few saves the device saw confirmed within three tenths
of a second: for people it is no longer true that saves are confirmed
quickly.

**First steps.** `/api/mutations` from the device's side; compare with
`saves-and-loads-are-quick`.

## saves-rarely-lag

**Measures.** The same saves, counted by the share confirmed within three
quarters of a second. Sync targets judged where the work happens: on the
device (cohort `foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="write-tail",app_sync_cohort="foreground"}`.

**Target and window:**
[saves-rarely-lag](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few saves the device saw confirmed within three
quarters of a second: for people it is no longer true that saves rarely lag.

**First steps.** `/api/mutations` from the device's side; compare with
`saves-and-loads-are-quick`.

## saves-never-hang

**Measures.** The same saves, counted by the share confirmed within two
seconds. Sync targets judged where the work happens: on the device (cohort
`foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="write-deadline",app_sync_cohort="foreground"}`.

**Target and window:**
[saves-never-hang](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few saves the device saw confirmed within two seconds:
for people it is no longer true that saves never hang.

**First steps.** `/api/mutations` from the device's side; compare with
`saves-and-loads-are-quick`.

## others-changes-show-at-once

**Measures.** Each change someone else makes that a person should see, such
as an opponent's move, the time from that person's device hearing of it
until it shows. This is the share within a fifth of a second. Sync targets
judged where the work happens: on the device (cohort `foreground`) or on the
server (cohort `server`). Metric:
`sync.work.target{app_sync_target="peer-fast",app_sync_cohort="foreground"}`.

**Target and window:**
[others-changes-show-at-once](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few other people's changes shown within a fifth of a
second of reaching the device: for people it is no longer true that other
people's changes show at once.

**First steps.** Applying incoming changes on the device: the merge and
rebase spans.

## others-changes-never-lag

**Measures.** The same changes from other people, counted by the share shown
within a second. Sync targets judged where the work happens: on the device
(cohort `foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="peer-tail",app_sync_cohort="foreground"}`.

**Target and window:**
[others-changes-never-lag](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few other people's changes shown within a second of
reaching the device: for people it is no longer true that other people's
changes never lag.

**First steps.** Applying incoming changes on the device: the merge and
rebase spans.

## reconnecting-is-quick

**Measures.** Each time a person's device loses the app and finds it again,
the time until it is back in step. This is the share within two seconds.
Sync targets judged where the work happens: on the device (cohort
`foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="reconnect-fast",app_sync_cohort="foreground"}`.

**Target and window:**
[reconnecting-is-quick](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few reconnections back in step within two seconds: for
people it is no longer true that reconnecting is quick.

**First steps.** The live-updates broker and the catch-up query after
reconnecting.

## reconnecting-never-stalls

**Measures.** The same reconnections, counted by the share back in step
within five seconds. Sync targets judged where the work happens: on the
device (cohort `foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="reconnect-tail",app_sync_cohort="foreground"}`.

**Target and window:**
[reconnecting-never-stalls](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few reconnections back in step within five seconds:
for people it is no longer true that reconnecting never stalls.

**First steps.** The live-updates broker and the catch-up query after
reconnecting.

## storage-answers-quickly

**Measures.** Each time the app reads or writes what it stores for people,
the time it takes. This is the share within twenty-five thousandths of a
second. Sync targets judged where the work happens: on the device (cohort
`foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="database-fast",app_sync_cohort="server"}`.

**Target and window:**
[storage-answers-quickly](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few reads and writes of stored data that took at most
twenty-five thousandths of a second: for people it is no longer true that
storage answers quickly.

**First steps.** `bun obs slow --since 1h --layer db --source prod`: the
slowest statements; pool saturation.

## storage-never-lags

**Measures.** The same reads and writes, counted by the share within a tenth
of a second. Sync targets judged where the work happens: on the device
(cohort `foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="database-tail",app_sync_cohort="server"}`.

**Target and window:**
[storage-never-lags](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few reads and writes of stored data that took at most
a tenth of a second: for people it is no longer true that storage never
lags.

**First steps.** `bun obs slow --since 1h --layer db --source prod`: the
slowest statements; pool saturation.

## changes-are-passed-on-quickly

**Measures.** Each change the app has to pass on to the other people it
concerns, the time from saving it until it is on its way to them. This is
the share within a quarter of a second. Sync targets judged where the work
happens: on the device (cohort `foreground`) or on the server (cohort
`server`). Metric:
`sync.work.target{app_sync_target="delivery-fast",app_sync_cohort="server"}`.

**Target and window:**
[changes-are-passed-on-quickly](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few changes passed on to the people they concern
within a quarter of a second: for people it is no longer true that changes
are passed on quickly.

**First steps.** Publishing to the live-updates broker after a save; the
outbox drain.

## changes-are-never-held-back

**Measures.** The same changes, counted by the share passed on within a
second. Sync targets judged where the work happens: on the device (cohort
`foreground`) or on the server (cohort `server`). Metric:
`sync.work.target{app_sync_target="delivery-tail",app_sync_cohort="server"}`.

**Target and window:**
[changes-are-never-held-back](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few changes passed on to the people they concern
within a second: for people it is no longer true that changes are never held
back.

**First steps.** Publishing to the live-updates broker after a save; the
outbox drain.

## reconnecting-works

**Measures.** Each time a person's device loses the app while they are
online, whether it finds it again and gets back in step. Sync targets judged
where the work happens: on the device (cohort `foreground`) or on the server
(cohort `server`). Metric:
`app.experience.target{app_experience_target="reconnect-succeeds"}`, sliced
by `app_platform`.

**Target and window:**
[reconnecting-works](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few reconnections that got back in step: for people it
is no longer true that reconnecting works.

**First steps.** The live-updates broker (`live-updates-can-connect`) and
the sync connection; certificate or broker credentials.

## waiting-changes-catch-up

**Measures.** Each change a person made while offline or before the app
could take it, the time from their device being able to send it until the
app has it. This is the share within ten seconds. Sync targets judged where
the work happens: on the device (cohort `foreground`) or on the server
(cohort `server`). Metric:
`app.experience.target{app_experience_target="pending-change-delivered"}`,
sliced by `app_platform`.

**Target and window:**
[waiting-changes-catch-up](../specs/runtime/changes-reach-everyone.openslo.yaml).

**Breach means.** Too few waiting changes the app had within ten seconds of
the device being able to send them: for people it is no longer true that
waiting changes catch up.

**First steps.** The upload of waiting changes: `bun obs errors --source
prod` for `/api/mutations`, and `changes-are-saved`.

## no-change-is-lost

**Measures.** Each change the app confirmed to a person, whether what it
stores holds that change exactly once, in the order it was made. A change
lost, doubled or reordered is a broken promise. Sync targets judged where
the work happens: on the device (cohort `foreground`) or on the server
(cohort `server`). Metric:
`app.service.target{app_service_target="change-kept-exactly"}`.

**Target and window:**
[no-change-is-lost](../specs/runtime/changes-reach-everyone.openslo.yaml).

This objective allows no failures: see [Integrity
violations](#integrity-violations).

**Breach means.** Too few confirmed changes the app holds exactly once and
in order: for people it is no longer true that no change is ever lost,
doubled or reordered.

**First steps.** Preserve evidence first. The reconciliation names the
change; trace it with `bun obs find <id>`.

## play-stays-smooth

**Measures.** While a person plays a game that moves on its own, such as
Pong or Light Cycles, the share of the screen's refreshes that come on time,
at sixty a second. Device metric, judged per event on the device. Metric:
`app.experience.target{app_experience_target="play-frame"}`, sliced by
`app_platform`.

**Target and window:**
[play-stays-smooth](../specs/games/live-play.openslo.yaml).

**Breach means.** Too few refreshes during play that came on time: for
people it is no longer true that play stays smooth.

**First steps.** The game loop of the game named in the slow spans; a
release that changed rendering.

## matched-games-start-quickly

**Measures.** Each time a person is paired with an opponent, the time until
both can play the matched game. This is the share ready within five seconds.
Device metric, judged per event on the device. Metric:
`app.experience.target{app_experience_target="matched-game-ready"}`, sliced
by `app_platform`.

**Target and window:**
[matched-games-start-quickly](../specs/games/live-play.openslo.yaml).

**Breach means.** Too few pairings in which the matched game was ready to
play within five seconds: for people it is no longer true that matched games
start quickly.

**First steps.** Matchmaking and the room server: `bun obs slow --since 1h
--source prod`.

## the-next-puzzle-is-ready

**Measures.** Each time a person moves on to the next puzzle, the time until
it is on the board. This is the share ready within a second. Device metric,
judged per event on the device. Metric:
`app.experience.target{app_experience_target="next-puzzle-ready"}`, sliced
by `app_platform`.

**Target and window:**
[the-next-puzzle-is-ready](../specs/games/live-play.openslo.yaml).

**Breach means.** Too few next puzzles on the board within a second: for
people it is no longer true that the next puzzle is ready at once.

**First steps.** Puzzle selection and loading: the query behind the next
puzzle.

## queued-work-starts-promptly

**Measures.** Each piece of work the app keeps to do later, such as passing
a change on or sending a notice, the time it waited before the app started
it. This is the share started within a minute. Server target, judged when
the work runs. Metric:
`app.service.target{app_service_target="queued-work-starts"}`.

**Target and window:**
[queued-work-starts-promptly](../specs/runtime/background-work.openslo.yaml).

**Breach means.** Too few queued work started within a minute of being
ready: for people it is no longer true that queued work starts promptly.

**First steps.** The scheduled drain (`background-work-gets-done`) and the
age of the oldest ready item.

## queued-work-never-sits-stuck

**Measures.** Every drain reports the age of the oldest ready piece of
queued work it took up (`outbox.ready.age`, seconds; 0 when nothing is
ready). Good minutes are those where nothing had waited more than five
minutes. Unlike `queued-work-starts-promptly`, which is judged only when
work starts, this sees work that has not started while it waits. It covers
every outbox consumer, billing or not.

**Target and window:**
[queued-work-never-sits-stuck](../specs/runtime/background-work.openslo.yaml).
99.9% of one-minute slices over 7 days, about ten minutes a week. The drain
runs every minute, so five minutes is five missed rounds.

**Breach means.** Durable work is ready and not being taken up: the drain is
failing, a claim lease keeps expiring, or one consumer's work blocks the
round.

**What recovers it, and how to confirm.** Ready work stays in the outbox
until a drain commits it, so nothing is lost. Check
`background-work-gets-done` and the `Scheduled outbox drain keeps failing`
alert; once a drain succeeds the oldest age falls back to seconds and the
page clears after its short window. Never edit outbox rows by hand.

## no-delivery-is-given-up

**Measures.** Each piece of work the app tries to hand on, whether it got
there rather than being given up after every try. Server target, judged when
the work runs. Metric:
`app.service.target{app_service_target="delivery-not-given-up"}`.

**Target and window:**
[no-delivery-is-given-up](../specs/runtime/background-work.openslo.yaml).

This objective allows no failures: see [Integrity
violations](#integrity-violations).

**Breach means.** Too few deliveries that got there: for people it is no
longer true that no delivery is given up.

**First steps.** The Worker logs for the given-up delivery: its destination
and last error.

## notices-go-out-promptly

**Measures.** Each notice the app owes a person, such as that it is their
turn, the time from it being due until the app sent it. This is the share
sent within a minute. Server target, judged when the work runs. Metric:
`app.service.target{app_service_target="notice-delivered"}`.

**Target and window:**
[notices-go-out-promptly](../specs/runtime/background-work.openslo.yaml).

**Breach means.** Too few notices sent within a minute of being due: for
people it is no longer true that notices go out promptly.

**First steps.** The notice sender and the drain; an outside push provider
answering slowly.

## payments-are-recorded

**Measures.** Each confirmation the payment company sends about someone
paying, whether the app took it in and acted on it. A confirmation that was
not genuine and was turned away is a correct answer. Server target, judged
when the payment company's confirmation is handled. Metric:
`app.service.target{app_service_target="payment-confirmation-handled"}`.

**Target and window:**
[payments-are-recorded](../specs/billing/payments.openslo.yaml).

**Breach means.** Too few payment confirmations the app took in and acted
on, or rightly turned away: for people it is no longer true that payments
are recorded.

**First steps.** Billing callback logs: an unverified signature means a
rotated webhook secret.

## paying-unlocks-at-once

**Measures.** Each time someone pays, the time until their account has what
they paid for. This is the share within thirty seconds. Server target,
judged when the payment company's confirmation is handled. Metric:
`app.service.target{app_service_target="access-after-payment"}`.

**Target and window:**
[paying-unlocks-at-once](../specs/billing/payments.openslo.yaml).

**Breach means.** Too few payments whose account had what was paid for
within thirty seconds: for people it is no longer true that paying unlocks
what was bought at once.

**First steps.** The confirmation handling and the entitlement write: `bun
obs slow --since 1h --source prod`.

## memberships-follow-the-payment-company

**Measures.** Each membership change at the payment company (a payment, a
renewal, a cancellation), the time from the payment company making it to
the app showing it, judged when reconciliation applies it. Server target
`app.service.target{app_service_target="membership-reflected"}`, recorded
through `recordMembershipReflected` in
`libs/billing-server-ts/src/reconciliation-metrics.ts`.

**Target and window:**
[memberships-follow-the-payment-company](../specs/billing/membership-recovery.openslo.yaml).
Fifteen minutes at 99% over 7 days. The bound assumes no webhook arrives at
all: a full discovery scan at least every ten minutes plus one round's own
time fits inside fifteen minutes, and the 1% budget absorbs a payment
company incident of a few hours in a week. `paying-unlocks-at-once` is the
fast path (thirty seconds, through the webhook); this objective is the
floor that holds without it.

**Breach means.** People who paid, renewed or cancelled waited more than
fifteen minutes to see it, so the recovery path itself is slow, not just
the webhooks.

**What recovers it, and how to confirm.** Nothing needs a person.
Reconciliation runs on its schedule and applies every change the payment
company reports, whatever its webhooks did. Confirm with
`no-membership-change-waits-long` and `memberships-are-rechecked-regularly`:
when both are green the backlog is draining, and this objective's budget
recovers as the bad events age out. If they are red, follow their sections.

## no-membership-change-waits-long

**Measures.** Every minute, reconciliation reports the age of the oldest
membership change it already knows about and has not yet applied (a change
announced by a webhook whose recheck failed, or found by a scan and not yet
written). Good minutes are those where nothing had waited more than fifteen
minutes. Gauge `billing.reconciliation.oldest.age` (seconds), 0 when nothing
waits.

**Target and window:**
[no-membership-change-waits-long](../specs/billing/membership-recovery.openslo.yaml).
99.5% of one-minute slices over 7 days: about 50 minutes a week, enough for
one payment company incident of under an hour. A change waits only after
reconciliation has seen it, so a stall shows here within fifteen minutes.

**Breach means.** Reconciliation knows of paid changes it cannot apply:
the payment company does not answer, or rounds fail.

**What recovers it, and how to confirm.** Each round retries every waiting
change; nothing is lost and nothing needs replaying. Check
`billing.provider.unavailable` (the payment company is down: the next round
catches up on its own once it answers) and `membership-rechecks-finish` (our
rounds fail: read the error with `bun obs last --errors --window 1h --source
prod` and ship a fix through Release). The page clears once the gauge stays
under fifteen minutes for its short window.

## memberships-are-rechecked-regularly

**Measures.** Every minute, the time since the last full discovery scan of
the payment company finished. Good minutes are those within half an hour.
Gauge `billing.reconciliation.scan.age` (seconds).

**Target and window:**
[memberships-are-rechecked-regularly](../specs/billing/membership-recovery.openslo.yaml).
99.5% of one-minute slices over 7 days. Half an hour is three missed
ten-minute scans: one slow or failed scan never breaks it, a stopped scanner
does within half an hour.

**Breach means.** A change the payment company made and no webhook
announced is not being discovered. This is the webhook-independent path,
so its breach is a correctness risk, not a performance one.

**What recovers it, and how to confirm.** The next successful scan resets
the age to zero; scans are idempotent, so a late one finds everything the
missed ones would have. If the gauge stopped arriving entirely, the
`Evidence quiet` alert for membership rechecks fires as well: see [The
team's evidence has gone quiet](../libs/observability-server-ts/README.md#the-teams-evidence-has-gone-quiet).

## membership-rechecks-finish

**Measures.** Each reconciliation round that reached the payment company,
whether it finished. Rounds that found the payment company unreachable are
counted apart (`app_outcome="provider_unavailable"`) and are not failures:
the round is retried and the wait shows in the objectives above. Counter
`billing.reconciliation.rounds`.

**Target and window:**
[membership-rechecks-finish](../specs/billing/membership-recovery.openslo.yaml).
99% over 7 days. A round is retried on the next schedule, so an occasional
failure only delays; a steady failure rate burns the budget within hours.

**Breach means.** Our own reconciliation code or database fails, not the
payment company.

**What recovers it, and how to confirm.** Read the failure (`bun obs last
--errors --window 1h --source prod`); if it began with a release, ship a fix
or revert through Release. Waiting changes are applied by the first round
that succeeds afterwards; no data repair is needed.

## Webhook health is performance

Webhooks from the payment company are a latency shortcut. Reconciliation
keeps every membership correct without them, so no webhook signal is an
objective and none pages: each pushes as a warning (`route="push"`) from
`libs/observability-server-ts/src/pipeline-alerts.ts`.

| Alert | Signal | Means |
| --- | --- | --- |
| Billing webhooks are being refused | `billing.callbacks` unverified or failed, 3 in 1 h | signature failures: the signing secret no longer matches the endpoint |
| Billing webhooks are not arriving | `billing.webhook.timeliness` missed 3 in 6 h, none first | endpoint missing or disabled at the payment company |
| Billing webhooks arrive after reconciliation | late 3 in 6 h and more than first | the payment company delivers slowly |
| Membership reconciliation backlog is growing | `billing.reconciliation.backlog` above 25 for 30 min | rounds are not keeping up |
| The billing provider is unreachable | `billing.provider.unavailable` above 15 min | the payment company is down |

None needs a person to restore correctness. `billing:sync` recreates or
re-enables the webhook endpoint on every release; the rest recover as the
payment company answers again. Their runbooks are in
[`libs/observability-server-ts/README.md`](../libs/observability-server-ts/README.md#alert-runbooks).

## privacy-requests-are-kept

**Measures.** Each request a person makes to delete their account or to get
a copy of their data, whether the app finished it by the time it promised.
Server target, judged when a request comes due. Metric:
`app.service.target{app_service_target="privacy-request-on-time"}`.

**Target and window:**
[privacy-requests-are-kept](../specs/profile/privacy-requests.openslo.yaml).

This objective allows no failures: see [Integrity
violations](#integrity-violations).

**Breach means.** Too few deletions and data copies finished by the promised
time: for people it is no longer true that privacy requests are kept on
time.

**First steps.** The deletion or copy job for the overdue request; it must
finish before anything else.
