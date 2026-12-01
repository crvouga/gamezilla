import { describe, expect, test } from 'bun:test';
import { capabilityUses } from './determinism-uses';

function capabilities(text: string, path = 'src/example.ts'): string[] {
  return [
    ...new Set(capabilityUses([{ path, text }]).map((use) => use.capability)),
  ].sort();
}

function flagged(text: string): boolean {
  return capabilities(text).length > 0;
}

describe('every direct use of a nondeterministic API is found', () => {
  const direct: readonly (readonly [string, string])[] = [
    ['Date.now()', 'clock'],
    ['new Date()', 'clock'],
    ['Date()', 'clock'],
    ['performance.now()', 'clock'],
    ['process.hrtime.bigint()', 'clock'],
    ['setTimeout(() => {}, 1)', 'timers'],
    ['setInterval(() => {}, 1)', 'timers'],
    ['queueMicrotaskLike(); requestAnimationFrame(() => {})', 'timers'],
    ['process.nextTick(() => {})', 'scheduling'],
    ['setImmediate(() => {})', 'scheduling'],
    ['await Bun.sleep(1)', 'timers'],
    ['Math.random()', 'random'],
    ['crypto.randomUUID()', 'random'],
    ['crypto.getRandomValues(new Uint8Array(1))', 'random'],
    ['await crypto.subtle.generateKey({ name: "x" }, true, [])', 'random'],
    ['await fetch("https://example.test")', 'network'],
    ['new WebSocket("wss://example.test")', 'network'],
    ['new XMLHttpRequest()', 'network'],
    ['Bun.serve({ fetch: () => new Response() })', 'network'],
    ['Bun.file("x").text()', 'filesystem'],
    ['await Bun.build({ entrypoints: ["a.ts"] })', 'filesystem'],
    ['Bun.spawn(["ls"])', 'process'],
    ['process.argv.slice(2)', 'process'],
    ['process.cwd()', 'process'],
    ['process.exit(1)', 'process'],
    ['process.env.HOME', 'environment'],
    ['process.env["HOME"]', 'environment'],
    ['Bun.env.HOME', 'environment'],
    ['import.meta.env.DEV', 'build'],
    ['process.env.NODE_ENV', 'build'],
    ['localStorage.getItem("k")', 'storage'],
    ['indexedDB.open("db")', 'storage'],
    ['navigator.userAgent', 'platform'],
    ['matchMedia("(min-width: 1px)")', 'platform'],
    ['process.platform', 'platform'],
    ['eval("1")', 'dynamic'],
    ['new Function("return 1")', 'dynamic'],
    ['globalThis[name]', 'dynamic'],
    ['new Intl.NumberFormat()', 'locale'],
    ['new Intl.DateTimeFormat("en")', 'locale'],
    ['new Date(0).getHours()', 'locale'],
    ['new Date(2020, 1, 1)', 'locale'],
    ['"a".localeCompare("b")', 'locale'],
    ['(1).toLocaleString()', 'locale'],
    ['new Date(0).toLocaleDateString("en")', 'locale'],
  ];
  for (const [source, capability] of direct)
    test(`${source} reads ${capability}`, () => {
      expect(capabilities(source)).toContain(capability);
    });
});

describe('aliases, indirection and dynamic access are followed', () => {
  const evasions: readonly string[] = [
    'const D = Date; D.now()',
    'const { now } = Date; now()',
    'const clock = { now: Date.now }',
    'const f = Date.now; f()',
    'const g = globalThis; g.Date.now()',
    'globalThis.Date.now()',
    'window.setTimeout(() => {}, 1)',
    'self["fetch"]("x")',
    'globalThis["Math"].random()',
    'const m = Math; m.random()',
    'const { random } = Math; random()',
    '(0, Date.now)()',
    '(Date as any).now()',
    'Date["now"]()',
    'Reflect.get(globalThis, "Date").now()',
    'const timer = setTimeout; timer(() => {}, 1)',
    'const run = (f = Date.now) => f()',
    'foo(Date)',
    'const C = performance; C.now()',
    'const e = process.env; e.HOME',
    'const { env } = process; env.HOME',
    'const { env: { HOME } } = process; HOME',
    'import { randomUUID } from "node:crypto"; randomUUID()',
    'import { randomBytes as rb } from "crypto"; rb(4)',
    'import crypto from "node:crypto"; crypto.randomInt(5)',
    'import * as c from "node:crypto"; c.randomBytes(1)',
    'const c = require("node:crypto"); c.randomUUID()',
    'const { randomUUID } = await import("node:crypto"); randomUUID()',
    'import { performance as p } from "node:perf_hooks"; p.now()',
    'import { setTimeout as sleep } from "node:timers/promises"; sleep(1)',
    'import fs from "node:fs"; fs.readFileSync("x")',
    'import { readFileSync } from "fs"; readFileSync("x")',
    'import { spawn } from "node:child_process"; spawn("ls")',
    'import { v4 } from "uuid"; v4()',
    'import { nanoid } from "nanoid"; nanoid()',
    'import { file } from "bun"; file("x")',
    'import { env } from "bun"; env.HOME',
    'import http from "node:http"; http.get("x")',
    'import process from "node:process"; process.argv',
    'inspect(globalThis)',
    'const host = globalThis as unknown as Host; use(host)',
    'const g = globalThis; run(g)',
    'export const root = globalThis',
    'await import(moduleName)',
    'require(moduleName)',
  ];
  for (const source of evasions)
    test(source, () => {
      expect(flagged(source)).toBe(true);
    });
});

describe('deterministic code and injected capabilities are accepted', () => {
  const clean: readonly string[] = [
    'new Date(0).toISOString()',
    'new Date(1700000000000).getTime()',
    'new Date("2024-01-01T00:00:00Z").getUTCHours()',
    'Date.UTC(2024, 0, 1)',
    'Date.parse("2024-01-01T00:00:00Z")',
    'const d = new Date(Date.UTC(2024, 0, 1)); d.getUTCDay()',
    'value instanceof Date',
    'const t: Date = input; t.getTime()',
    'function f(Date: { now(): number }) { return Date.now() }',
    'const fetch = deps.fetch; fetch("x")',
    'function f(setTimeout: (n: number) => void) { setTimeout(1) }',
    'const f = (clock: { now(): number }) => clock.now()',
    'timers.setTimeout(() => {}, 1)',
    'this.fetch("x")',
    'obj.process.env',
    'const process = { env: {} }; process.env',
    'import { createHash } from "node:crypto"; createHash("sha256")',
    'await crypto.subtle.digest("SHA-256", data)',
    'typeof window !== "undefined"',
    'if (globalThis === other) run()',
    'releaseOnPageHide(window, client)',
    'const host = globalThis as unknown as Host; host.addEventListener("x", f)',
    'type T = typeof Date; interface I { fetch: typeof fetch }',
    'const x = { Date: 1, fetch: 2 }; x.Date',
    '"b".localeCompare("a", "en")',
    '(1).toLocaleString("en-US")',
    'new Intl.NumberFormat("en-US").format(1)',
    'new Intl.DateTimeFormat("en-US", { timeZone: "UTC" })',
    'new Date(0).toLocaleDateString("en-US", { timeZone: "UTC" })',
    'WebSocket.OPEN',
    'import type { Clock } from "@pkgs/clock-shared-ts/types"',
    'const require = (id: string) => id; require(name)',
    'const seeded = (seed: number) => () => (seed = (seed * 1664525) % 4294967296)',
    'const text = "Date.now() setTimeout fetch process.env"',
  ];
  for (const source of clean)
    test(source, () => {
      expect(capabilities(source)).toEqual([]);
    });
});

test('reports the line and the offending expression', () => {
  const uses = capabilityUses([
    { path: 'src/a.ts', text: 'const a = 1;\nconst b = Date.now();\n' },
  ]);
  expect(uses).toEqual([
    { path: 'src/a.ts', capability: 'clock', line: 2, what: 'Date.now' },
  ]);
});

test('JSX and TypeScript syntax parse', () => {
  expect(
    capabilities(
      'export const V = () => <div onClick={() => localStorage.clear()} />;',
      'src/view.tsx'
    )
  ).toEqual(['storage']);
});
