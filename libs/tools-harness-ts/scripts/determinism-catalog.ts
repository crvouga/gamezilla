export const CAPABILITIES = [
  'clock',
  'timers',
  'scheduling',
  'random',
  'network',
  'filesystem',
  'process',
  'environment',
  'build',
  'storage',
  'platform',
  'locale',
  'dynamic',
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export const PROPAGATING: ReadonlySet<Capability> = new Set(
  CAPABILITIES.filter(
    (capability) =>
      capability !== 'build' &&
      capability !== 'dynamic' &&
      capability !== 'scheduling'
  )
);

export function isCapability(word: string): word is Capability {
  return CAPABILITIES.includes(word);
}

export const GLOBAL_OBJECTS: ReadonlySet<string> = new Set([
  'globalThis',
  'global',
  'self',
  'window',
  'frames',
]);

export const CAPABILITY_ADVICE: Readonly<Record<Capability, string>> = {
  clock:
    'take the instant as an argument or inject Clock (@pkgs/clock-shared-ts); wall clocks exist only at declared boundaries',
  timers:
    'inject Timers (@pkgs/clock-shared-ts) so a harness can advance virtual time',
  scheduling:
    'yielding to the host event loop is allowed only in the named quiescence and scheduling modules; take the continuation as a parameter',
  random:
    'take a seed or inject random / createId (@pkgs/uuid-shared-ts); production entropy is read only at a declared boundary',
  network:
    'inject an HttpClient (@pkgs/http-client-shared-ts) or a transport port; sockets open only at a declared boundary',
  filesystem:
    'inject an ObjectStore (@pkgs/object-store-root-shared-ts); the file system is touched only at a declared boundary',
  process:
    'pass the argument, working directory or process fact in as a value from the entry point (@pkgs/os-server-ts for spawning)',
  environment:
    'read the variable once at the entry point and pass the value (or a typed config) down',
  build:
    'build flags are compile-time constants: read one at the entry point or in one named flag module, never inside rules',
  storage:
    'go through the local SQLite database and mutations, or a storage port injected from the entry point',
  platform:
    'read the observation at the entry point (a device or viewport port) and pass it in as a value',
  locale:
    'pass an explicit locale and time zone (Intl.DateTimeFormat(locale, { timeZone })), use UTC getters and code-unit comparison',
  dynamic:
    'name the capability statically: dynamic code and computed access to the global object hide ambient authority',
};

export const GLOBAL_RULES: ReadonlyMap<string, Capability> = new Map([
  ['Date.now', 'clock'],
  ['performance', 'clock'],
  ['process.hrtime', 'clock'],
  ['process.uptime', 'clock'],
  ['Bun.nanoseconds', 'clock'],
  ['Temporal.Now', 'clock'],
  ['setTimeout', 'timers'],
  ['setInterval', 'timers'],
  ['setImmediate', 'scheduling'],
  ['clearTimeout', 'timers'],
  ['clearInterval', 'timers'],
  ['clearImmediate', 'scheduling'],
  ['requestAnimationFrame', 'timers'],
  ['cancelAnimationFrame', 'timers'],
  ['requestIdleCallback', 'timers'],
  ['cancelIdleCallback', 'timers'],
  ['process.nextTick', 'scheduling'],
  ['Bun.sleep', 'timers'],
  ['Bun.sleepSync', 'timers'],
  ['Atomics.wait', 'timers'],
  ['Atomics.waitAsync', 'timers'],
  ['AbortSignal.timeout', 'timers'],
  ['Math.random', 'random'],
  ['crypto.getRandomValues', 'random'],
  ['crypto.randomUUID', 'random'],
  ['crypto.subtle.generateKey', 'random'],
  ['Bun.randomUUIDv7', 'random'],
  ['Bun.randomUUIDv5', 'random'],
  ['fetch', 'network'],
  ['XMLHttpRequest', 'network'],
  ['WebSocket', 'network'],
  ['EventSource', 'network'],
  ['WebTransport', 'network'],
  ['RTCPeerConnection', 'network'],
  ['BroadcastChannel', 'network'],
  ['navigator.sendBeacon', 'network'],
  ['Bun.serve', 'network'],
  ['Bun.connect', 'network'],
  ['Bun.listen', 'network'],
  ['Bun.udpSocket', 'network'],
  ['Bun.file', 'filesystem'],
  ['Bun.write', 'filesystem'],
  ['Bun.Glob', 'filesystem'],
  ['Bun.build', 'filesystem'],
  ['Bun.stdin', 'filesystem'],
  ['Bun.stdout', 'filesystem'],
  ['Bun.stderr', 'filesystem'],
  ['Bun.spawn', 'process'],
  ['Bun.spawnSync', 'process'],
  ['Bun.$', 'process'],
  ['Bun.argv', 'process'],
  ['Bun.main', 'process'],
  ['Bun.which', 'process'],
  ['Worker', 'process'],
  ['SharedWorker', 'process'],
  ['process', 'process'],
  ['process.platform', 'platform'],
  ['process.arch', 'platform'],
  ['process.env', 'environment'],
  ['process.env.NODE_ENV', 'build'],
  ['Bun.env', 'environment'],
  ['Deno', 'process'],
  ['Deno.env', 'environment'],
  ['import.meta.env', 'build'],
  ['localStorage', 'storage'],
  ['sessionStorage', 'storage'],
  ['indexedDB', 'storage'],
  ['caches', 'storage'],
  ['cookieStore', 'storage'],
  ['document.cookie', 'storage'],
  ['navigator', 'platform'],
  ['matchMedia', 'platform'],
  ['devicePixelRatio', 'platform'],
  ['screen', 'platform'],
  ['innerWidth', 'platform'],
  ['innerHeight', 'platform'],
  ['Audio', 'platform'],
  ['AudioContext', 'platform'],
  ['webkitAudioContext', 'platform'],
  ['eval', 'dynamic'],
]);

export const MODULE_RULES: ReadonlyMap<string, Capability> = new Map([
  ['fs', 'filesystem'],
  ['fs/promises', 'filesystem'],
  ['child_process', 'process'],
  ['worker_threads', 'process'],
  ['cluster', 'process'],
  ['os', 'process'],
  ['readline', 'process'],
  ['readline/promises', 'process'],
  ['tty', 'process'],
  ['v8', 'process'],
  ['vm', 'dynamic'],
  ['http', 'network'],
  ['https', 'network'],
  ['http2', 'network'],
  ['net', 'network'],
  ['tls', 'network'],
  ['dgram', 'network'],
  ['dns', 'network'],
  ['dns/promises', 'network'],
  ['ws', 'network'],
  ['undici', 'network'],
  ['axios', 'network'],
  ['node-fetch', 'network'],
  ['got', 'network'],
  ['ky', 'network'],
  ['socket.io-client', 'network'],
  ['timers', 'timers'],
  ['timers/promises', 'timers'],
  ['perf_hooks', 'clock'],
  ['crypto.randomBytes', 'random'],
  ['crypto.randomInt', 'random'],
  ['crypto.randomUUID', 'random'],
  ['crypto.randomFill', 'random'],
  ['crypto.randomFillSync', 'random'],
  ['crypto.getRandomValues', 'random'],
  ['crypto.generateKey', 'random'],
  ['crypto.generateKeySync', 'random'],
  ['crypto.generateKeyPair', 'random'],
  ['crypto.generateKeyPairSync', 'random'],
  ['crypto.webcrypto', 'random'],
  ['uuid', 'random'],
  ['nanoid', 'random'],
  ['ulid', 'random'],
  ['cuid', 'random'],
  ['@paralleldrive/cuid2', 'random'],
  ['short-uuid', 'random'],
  ['shortid', 'random'],
  ['uniqid', 'random'],
  ['ksuid', 'random'],
  ['@lukeed/uid', 'random'],
]);

export const MODULE_ALIASES: ReadonlyMap<string, string> = new Map([
  ['process', 'process'],
  ['bun', 'Bun'],
]);

export const LOCAL_TIME_METHODS: ReadonlySet<string> = new Set([
  'getHours',
  'getMinutes',
  'getFullYear',
  'getMonth',
  'getDate',
  'getDay',
  'getTimezoneOffset',
  'setHours',
  'setMinutes',
  'setFullYear',
  'setMonth',
  'setDate',
  'toDateString',
  'toTimeString',
]);

export const LOCALE_METHODS: ReadonlyMap<string, number> = new Map([
  ['localeCompare', 2],
  ['toLocaleString', 1],
  ['toLocaleUpperCase', 1],
  ['toLocaleLowerCase', 1],
  ['toLocaleDateString', 2],
  ['toLocaleTimeString', 2],
]);

export const SAFE_PATHS: ReadonlySet<string> = new Set([
  'WebSocket.CONNECTING',
  'WebSocket.OPEN',
  'WebSocket.CLOSING',
  'WebSocket.CLOSED',
  'EventSource.CONNECTING',
  'EventSource.OPEN',
  'EventSource.CLOSED',
]);

export function matchRule(
  rules: ReadonlyMap<string, Capability>,
  path: string
): Capability | undefined {
  let best: string | undefined;
  for (const prefix of rules.keys()) {
    const covers = path === prefix || path.startsWith(`${prefix}.`);
    if (covers && (best === undefined || prefix.length > best.length))
      best = prefix;
  }
  return best === undefined ? undefined : rules.get(best);
}
