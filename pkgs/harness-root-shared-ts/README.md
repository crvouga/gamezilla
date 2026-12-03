# `@pkgs/harness-root-shared-ts`

Deterministic simulation testing for TypeScript. Same seed + args + action
choices ⇒ the same timeline. Packages declare a **System** that boots a typed
surface `S` behind a **Runtime**; the framework drives **Actions**, checks
**Properties**, and records a **Recording** for replay.
The algebra does not know about clients, browsers, SQL, rooms, or networks — a
Runtime supplies those. Root policy: [`README.md`](../../README.md#correctness-machinery).

---

## Glossary

| Term | Meaning |
| --- | --- |
| **Runtime** | Fidelity factory (`virtualTimeRuntime` / `realTimeRuntime`) or a catalog entry from `defineRuntime`. Passed into `defineSystem` via `runtimes`; opens a Session. |
| **Session** | Kernel + ports for one node (`clock`, `timers`, `createId`, `random`, `network`, `fork`, `waitForIdle`, `advanceTime`). Harness-only. |
| **System** | `defineSystem({ name, create, runtimes, actions?, properties?, args?, sample? })` — recipe → `S` with catalogs declared upfront. |
| **harness `S`** | Typed surface returned by `create(session, args)`. Data only — no wait/drain methods. |
| **Action** | Named stimulus `{ enabled, weight, args?, sample?, pool?, act, is }` from `defineAction`, listed in `defineSystem({ actions })`. `action.is(checkpoint)` narrows the applied stimulus inside a property. |
| **Property** | Model-based checkpoint check `{ setup?, check(s, model, action) }` from `defineProperty`, listed in `defineSystem({ properties })`. Assert with the pre-update model; optionally return the next model. `action` is null on boot / `s.assert` / dispose. |
| **Run** | Opened by `system.run({ seed, runtime?, args? })`. Drive with `apply` / `read` / `assert` / `advanceTime` / `until` / `never` / `randomActions`. |
| **randomActions** | Weighted random walk over the action pool (`s.randomActions`). Returns a `RandomActionsReport`. |
| **explore** | `system.explore` — search (episodes × randomActions + shrink). Throws `ExploreFailedError`. |
| **replay** | `system.replay(recording)` — re-apply a Recording. |
| **Recording** | `{ version, seed, args, steps, meta }` — shrinkable repro artifact (action log, not UI frames). |
| **sample** | How explore / randomActions draws system args (`sample: () => Gen<Args>`) or action args (`sample: (s) => Gen<A>`). |
| **waitForIdle** | `session.waitForIdle()` — drain the scheduler to quiescence (also runs after each checkpoint). |
| **advanceTime** | `s.advanceTime(ms)` — virtual (or wall) clock tick as a checkpoint. |
| **read** | Plain `(s: S, ...args) => T`. Observed via `s.read(fn, …args)`. |

---

## Public entrypoints

| Import | Contents |
| --- | --- |
| `@pkgs/harness-root-shared-ts` | `defineSystem` / `defineAction` / `defineProperty` / `defineRuntime` / `virtualTimeRuntime` / `realTimeRuntime` / Recording helpers + types (`Run`, `System`, `Action`, …) |
| `@pkgs/harness-root-shared-ts/internals` | Clock / scheduler / rng / network factories. **Runtime authors only.** |
| `@pkgs/harness-root-shared-ts/notification-policy` | `createNotificationGate` / `NotificationPolicy`: a seeded, virtual-time gate a harness puts in front of every optional notification channel (webhooks, pushes, wake-ups) to deliver, suppress, drop, duplicate, delay, reorder or misdirect them, so a suite proves the outcome never depends on one arriving |
| `@pkgs/harness-root-shared-ts/fast-check` | `gen(arbitrary)`, `arbitrary(gen)`, `randomGeneratorOver` (`assertProperty` and JSON arbs live in the leaf `@pkgs/property-shared-ts`) |

Free `explore` / `replay` / `run` are **not** exported from the root — use
`system.explore` / `system.replay` / `system.run`. Catalog nouns use
`defineAction` / `defineProperty` / `defineRuntime` and are
passed into `defineSystem` upfront.

---

## Authoring

```ts
import {
  defineAction,
  defineProperty,
  defineRuntime,
  defineSystem,
  virtualTimeRuntime,
} from '@pkgs/harness-root-shared-ts';
import { gen } from '@pkgs/harness-root-shared-ts/fast-check';
import fc from 'fast-check';

export const put = defineAction({
  name: 'put',
  enabled: (s: KvHarness) => s.clients.length > 0,
  weight: 3,
  args: ['client:0', 'a', '1'] as const,
  sample: (s) =>
    gen(
      fc.tuple(
        fc.constantFrom(...s.clients.map((c) => c.id)),
        fc.string({ minLength: 1, maxLength: 8 }),
        fc.string({ maxLength: 16 })
      )
    ),
  act: (s, client: string, key: string, value: string) => {
    /* ... */
  },
});

export const kv = defineSystem({
  name: 'kv',
  args: { clients: 2 },
  sample: () => gen(fc.record({ clients: fc.integer({ min: 1, max: 3 }) })),
  create(session, args: { clients: number }) {
    const server = startServer(session.fork('server'));
    const clients = range(args.clients).map((i) =>
      startClient(session.fork(`client:${i}`), server)
    );
    return { session, server, clients };
  },
  runtimes: [
    defineRuntime({
      default: true,
      name: 'virtual',
      create: () => virtualTimeRuntime(),
    }),
  ],
  actions: [put],
  properties: [
    defineProperty({
      name: 'invariants',
      check: async (s) => {
        /* ... */
      },
    }),
  ],
});

export const get = (s: KvHarness, client: string, key: string) =>
  s.clients.find((c) => c.id === client)!.get(key);

await using s = await kv.run({ seed: 7 });
await s.apply(put);
await s.apply(put, 'client:1', 'b', '2');
expect(await s.read(get, 'client:0', 'a')).toBe('1');
await s.advanceTime(100);
await s.randomActions({ steps: 20 });

await kv.explore({ episodes: 20, steps: 40, seed: 42 });
```

`create` is `(session, args) => S | Promise<S>`. Do not sample inside `create`.
Omit `sample` on the system when every episode should use `args`.

## Layout

```
src/index.ts       public algebra
src       virtualTimeRuntime / realTimeRuntime / createRuntime (internal) / Session
src        defineSystem / defineAction / defineProperty / defineRuntime / recording
src           run / randomActions / explore / checkpoint (internal)
src/internals/     clocks, schedulers, rng, fingerprint, json, timers
src/models/        in-process network
src    gen / arbitrary adapters
```

---

## Do / don't

- **Do** pass actions, properties, and runtimes into `defineSystem` upfront.
- **Do** keep `S` as data. Reads = functions; stimuli = actions.
- **Do** put defaults on `args` and samplers on `sample`.
- **Do** wait with `s.until` / `s.never`; advance with `s.advanceTime`.
- **Don't** add package-local World openers or kit DSLs around `defineSystem` /
  `run` / `explore`.
- **Don't** put `Session` / `Runtime` in product `ClientEnv` / `ServerEnv` —
  unpack ports at the composition root.
- **Don't** import `@pkgs/harness-root-shared-ts/internals` from product or harness kits.
- **Don't** read `process.env` for seeds.
- **Don't** define hosts here: a host is a named `defineRuntime` entry on
  `defineSystem`; product hosts (`in-process`, `bun-webview`) live in
  `@libs/harness-ts`.
