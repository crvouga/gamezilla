# Startup diagnosis readiness addendum

Concurrency exception: this task does not edit the shared
[readiness matrix](../../docs/SELF_SERVICE_READINESS.md). This package-local
addendum records the observability change for the same pull request.

The existing startup failure screen keeps its reload action, advice and
saved-work assurance. Its displayed reference now enters the existing
`product-crash` feedback boundary before checking for the opening shell.
Only fixed classification text and the generated reference are added. The
original exception, URL, query string and stack are not copied into this event.
The existing browser error recorder can independently record the exception.

Automated evidence: `tests/start-browser-application.test.ts` asserts the
reference event even without the shell and excludes literal private error
content. `pkgs/feedback-client-ts/tests/startup-reference.test.ts` checks
capture and storage reopening without telemetry. Recovery and import retry
logic are owned by the concurrent asset recovery task.

The local feedback trail is bounded to five minutes and 300 events. Cache
storage may be unavailable, cleared, or terminated before a write finishes.
A person must submit a report for operators to receive it. No automatic
server delivery or alert is claimed. Failure of the root entry or feedback
bundle itself remains outside this boundary. Loading, empty, success,
permissions and mutation retry states are unchanged by this diagnosis work.

Operator steps: [diagnosis command](../../pkgs/observability-cli-shared-ts/README.md).
