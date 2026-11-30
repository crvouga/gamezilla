# Diagnose recorded failures

Run `bun obs errors --since 1h --source prod --env prd` for production.
The existing command prints its resolved source and UTC range, failed trace
ids, and evidence for up to ten traces: recorded build, environment, service,
route or test journey, error narrative, and a source-preserving drilldown.
Follow each `next` command for the full trace. Missing context says
`not recorded`. Unavailable traces say so and retain a drilldown command.

The impact count is returned failed traces, not people, sessions, or a total
production failure count. Search truncation warnings still apply. Detail
expansion is capped independently of the search limit. `--json` retains the
existing machine-readable search output without extra trace reads.

For an alert, start with the existing [Health work items and Grafana
runbook](../../docs/SLO_RUNBOOK.md#answering-any-alert). For identity and
journey reconstruction, use `bun obs person` as described by `bun obs help`.
No new telemetry collection, backend, or impact estimator is introduced.

Startup failures before telemetry loads are kept by the existing feedback
recorder. Match the displayed reference in a submitted report's debug trail,
using the [feedback report tools](../feedback-client-ts/README.md).
This local trail is not an automatic server alert or a trace. Its five-minute
window and storage limitations apply. If the root entry or feedback bundle
itself fails to load, this recorder cannot run.
