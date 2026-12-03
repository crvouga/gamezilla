# Determinism

Given the same initial state, explicit inputs and execution order, the product behaves identically. Every observation of the world (time, entropy, ids, network, files, environment, device, locale) is an explicit input that crosses one declared boundary. This page is the pattern and the enforcement; [`AGENTS.md`](../AGENTS.md) holds the rule.

## The shape

| Layer | Holds | Rule |
| --- | --- | --- |
| Deterministic core | domain rules, state transitions, game engines, sync logic, validation (`*-shared-ts`, every non-entry module) | Takes values (an instant, a seed, an id, a locale and time zone). Never reads the world. Cannot import a wall module. |
| Effect interfaces | `Clock`, `Timers` (`@pkgs/clock-shared-ts`), `HttpClient` (`@pkgs/http-client-shared-ts`), `createId` / `random` (`@pkgs/uuid-shared-ts`), `ObjectStore`, `SqlClient`, auth and billing ports | One narrow capability each. Prefer passing the value (`env.now()` result) over passing the capability. |
| Effect implementations | wall adapters and the deterministic simulations in `@pkgs/harness-root-shared-ts` | Wall adapters are boundary files. The simulation owns virtual time, a seeded `rng` with forked streams, a scheduler with seeded tie-breaking, and a trace recorder. |
| Entry points | composition roots (`createClient(env)`, `createServer(env)`, `createRoomServer(env)`, `createHarness`), CLI scripts, process entries | Read the world once, hand values and ports down. |

## Declaring a boundary

A file that reads the world declares exactly what it reads, in its first lines:

```ts
// @io-wall-ok clock timers
```

The capabilities are `clock`, `timers`, `scheduling`, `random`, `network`, `filesystem`, `process`, `environment`, `build`, `storage`, `platform`, `locale` and `dynamic` (computed access to the global object, `eval`, a computed module specifier, the global object handed to other code). There is no bare marker.

`lint` (every package, `libs/tools-harness-ts/scripts/determinism-*.ts`) reads the TypeScript syntax tree and fails when:

- a file reads a capability it did not declare, including through an alias (`const D = Date`, `const { now } = Date`, `globalThis["Date"]`, `Reflect.get(globalThis, "Date")`, `(0, Date.now)()`, a renamed import of `node:crypto`, `require`, `await import(...)`);
- a file declares a capability it does not read (a stale declaration hides the next real read);
- a test other than `*.contract.test.*` reads the clock, timers, randomness or the network;
- a deterministic (`isomorphic`) package declares a boundary the package.json does not list under `"wallModules"` with a reason, or imports a listed wall module (the imported capabilities become the importer's reads, so the core cannot reach the wall even transitively);
- a package depends on an id, date or random library, or on a driver confined elsewhere (`determinism-dependencies.ts`);
- source SQL mints time, ids or randomness (`determinism-sql.ts`).

A file that cannot carry its own marker (the budget-enforcement files an administrator must sign for) is declared in its package.json under `"externalDeclarations": { "scripts/x.ts": { "reads": ["clock"], "reason": "…" } }`. The same exactness applies: an undeclared read or a stale entry fails, the file keeps a bare `// @io-wall-ok` or none, declaring in both places fails, and a deterministic (`isomorphic`) package may not use it. Today only `libs/tools-harness-ts` lists entries, all in `ci-budget-guard*`, `ci-budgets-fixture` and `ci-watchdog-cli`.

Locale and time zone: `Intl.*`, `toLocale*`, `localeCompare` need an explicit locale (and, for dates, an explicit `timeZone`); `getHours()` and friends and `new Date(y, m, d)` read the local zone, so use the UTC variants.

Messages say what was read and where the value should come from. Fixtures with positive and negative cases: `determinism-uses.test.ts`, `determinism-policy.test.ts`, `determinism-sql.test.ts`, `determinism-dependencies.test.ts`.

## Databases

- No `DEFAULT`, trigger, generated column, sequence or `SERIAL` anywhere: the schema DSL has no way to declare one, reconciliation drops defaults, and `runtime-shared-ts/tests/schema-determinism.test.ts` checks the emitted Postgres and SQLite DDL of the whole product schema.
- Every row id is application-supplied text; `created_at` / `updated_at` come from `env.now()`.
- Mutation SQL that names `now()`, `CURRENT_TIMESTAMP`, `gen_random_uuid()`, `random()`, `nextval`, `datetime('now')` and the rest is rejected at run time (`NONDETERMINISTIC_SQL`), and the same list is a lint failure in source.
- Reads that need an order say `ORDER BY` with a unique tiebreak; the harness compares result sets, not engine order.

## Simulation and replay

`@pkgs/harness-root-shared-ts` (`defineSystem`, `run`, `explore`, `replay`) owns virtual time, seeded randomness with forked streams (adding a draw to one stream never moves another), seeded choice among tasks due at the same instant, network behaviour and a trace. A recording is the seed plus the action steps; `system.replay` reproduces a failure with no wall clock, network or entropy. `trapAmbientAccess` / `withoutAmbientAccess` replace the wall globals with traps for the duration of a run, so a run that reaches for ambient time fails loudly (`determinism.property.test.ts`).

## What is proven and what is tested

Nothing here is machine-checked proof.

- By construction: the schema DSL cannot express a default; the capability checker rejects an undeclared read in every file the syntax tree reaches.
- Tested by property: identical seed and steps give identical walks; replaying a recording reproduces it; tie-breaking repeats per seed and different seeds reach different valid orders; the walk runs under the ambient trap.
- Tested by example: the product schema's DDL, the SQL ban list, the dependency policy and every analyzer fixture.

## Known limits

- The checker follows aliases through variables, destructuring, imports and `Reflect.get`. It does not follow a capability through a function parameter, a closure returned from another module, or a dependency's internals.
- Declared boundaries are trusted: a boundary file may read what it declares, and nothing proves it passes the value down faithfully.
- The scheduler yields to the host event loop (`setImmediate`) to detect quiescence; a task awaiting real I/O races it. `scheduling`, `build` and `dynamic` do not propagate to importers.
- Observability (`@opentelemetry/*`) mints span ids and timestamps from its own clock and entropy. They are telemetry only and never an input to application behaviour.
- Device time zone is read at the UI formatting sites that declare `locale`; locale itself comes from the i18n context.
- `Math.sin`, `Math.pow` and the other transcendental functions are not bit-identical across engines. Game rules that need exact cross-engine results use integer arithmetic; this is not yet checked mechanically.
- `queueMicrotask` and promise ordering are treated as deterministic (single-threaded FIFO); `Promise.race` between wall sources is not.
- Dynamic `import()` loaders in test indexes (`tests/*/index.ts`) are not checked for ordering beyond the sort they apply.
