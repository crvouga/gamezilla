// @io-wall-ok filesystem process environment platform
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { currentHost } from './package-hosts';

const REPO_ROOT = join(import.meta.dirname, '../../..');

type JsonRecord = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type ToolchainPins = {
  readonly swift: string;
  readonly xcode: string;
  readonly simulatorDevice: string;
  readonly simulatorRuntime: string;
};

function recordField(value: unknown, key: string): JsonRecord {
  if (!isRecord(value)) return {};
  const field = value[key];
  return isRecord(field) ? field : {};
}

export function parsePins(text: string): ToolchainPins {
  const config: unknown = Bun.TOML.parse(text);
  const vars = recordField(config, 'vars');
  const swiftTool = recordField(recordField(config, 'tools'), 'swift');
  const read = (value: unknown, what: string): string => {
    if (typeof value !== 'string' || value === '')
      throw new ToolchainError(`mise.toml does not pin ${what}`);
    return value;
  };
  return {
    swift: read(swiftTool['version'], '[tools] swift.version'),
    xcode: read(vars['xcode_version'], '[vars] xcode_version'),
    simulatorDevice: read(
      vars['ios_simulator_device'],
      '[vars] ios_simulator_device'
    ),
    simulatorRuntime: read(
      vars['ios_simulator_runtime'],
      '[vars] ios_simulator_runtime'
    ),
  };
}

export function readPins(root: string = REPO_ROOT): ToolchainPins {
  return parsePins(readFileSync(join(root, 'mise.toml'), 'utf8'));
}

export class ToolchainError extends Error {}

export function normalizeVersion(version: string): string {
  const parts = version.split('.');
  for (let count = parts.length; count < 3; count += 1) parts.push('0');
  return parts.join('.');
}

export function parseSwiftVersion(output: string): string | undefined {
  const apple = /swiftlang-(\d+\.\d+\.\d+)/.exec(output)?.[1];
  if (apple !== undefined) return apple;
  const plain = /Swift version (\d+\.\d+(?:\.\d+)?)/.exec(output)?.[1];
  return plain === undefined ? undefined : normalizeVersion(plain);
}

export function parseXcodeVersion(output: string): string | undefined {
  return /^Xcode (\d+(?:\.\d+)*)/m.exec(output)?.[1];
}

type Run = (
  command: string,
  args: readonly string[],
  env?: NodeJS.ProcessEnv
) => { readonly status: number | null; readonly stdout: string };

const run: Run = (command, args, env = process.env) => {
  const result = spawnSync(command, args, { encoding: 'utf8', env });
  return {
    status: result.error === undefined ? result.status : null,
    stdout: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  };
};

function xcodeVersionAt(developerDir: string): string | undefined {
  const result = run('xcrun', ['xcodebuild', '-version'], {
    ...process.env,
    DEVELOPER_DIR: developerDir,
  });
  return result.status === 0 ? parseXcodeVersion(result.stdout) : undefined;
}

function installedXcodes(): readonly string[] {
  const applications = '/Applications';
  if (!existsSync(applications)) return [];
  return readdirSync(applications)
    .filter((entry) => /^Xcode.*\.app$/.test(entry))
    .sort()
    .map((entry) => join(applications, entry, 'Contents', 'Developer'));
}

function explicitDeveloperDir(explicit: string, pins: ToolchainPins): string {
  const version = xcodeVersionAt(explicit);
  if (version === pins.xcode) return explicit;
  throw new ToolchainError(
    `DEVELOPER_DIR=${explicit} is Xcode ${version ?? '(none)'}, but mise.toml pins Xcode ${pins.xcode}. Unset DEVELOPER_DIR or point it at Xcode ${pins.xcode}.`
  );
}

function activeDeveloperDir(): string {
  const selected = run('xcode-select', ['-p']);
  return selected.status === 0 ? selected.stdout.trim() : '';
}

function missingXcodeError(
  pins: ToolchainPins,
  active: string,
  found: readonly {
    readonly dir: string;
    readonly version: string | undefined;
  }[]
): ToolchainError {
  const seen = found.map((x) => `${x.version ?? '?'} (${x.dir})`).join(', ');
  return new ToolchainError(
    [
      `Xcode ${pins.xcode} is required (mise.toml [vars] xcode_version) and is not installed.`,
      active.includes('CommandLineTools')
        ? `The active developer directory is the Command Line Tools (${active}), which has no iOS SDK.`
        : `Active developer directory: ${active || '(none)'}.`,
      `Installed: ${seen || 'no /Applications/Xcode*.app'}.`,
      `Install it (\`mise exec xcodes@latest -- xcodes install ${pins.xcode}\`, or from developer.apple.com), then rerun.`,
    ].join('\n')
  );
}

export function resolveDeveloperDir(
  pins: ToolchainPins = readPins(),
  env: NodeJS.ProcessEnv = process.env
): string {
  const explicit = env['DEVELOPER_DIR']?.trim();
  if (explicit) return explicitDeveloperDir(explicit, pins);
  const active = activeDeveloperDir();
  if (active !== '' && xcodeVersionAt(active) === pins.xcode) return active;
  const found = installedXcodes().map((dir) => ({
    dir,
    version: xcodeVersionAt(dir),
  }));
  const match = found.find((xcode) => xcode.version === pins.xcode);
  if (match !== undefined) return match.dir;
  throw missingXcodeError(pins, active, found);
}

export type SwiftInvocation = {
  readonly command: string;
  readonly prefix: readonly string[];
  readonly env: NodeJS.ProcessEnv;
};

export function resolveSwift(
  pins: ToolchainPins = readPins(),
  env: NodeJS.ProcessEnv = process.env
): SwiftInvocation {
  const host = currentHost();
  const invocation: SwiftInvocation | undefined =
    host === 'macos'
      ? {
          command: 'xcrun',
          prefix: ['swift'],
          env: { ...env, DEVELOPER_DIR: resolveDeveloperDir(pins, env) },
        }
      : host === 'linux'
        ? { command: 'mise', prefix: ['exec', '--', 'swift'], env }
        : undefined;
  if (invocation === undefined)
    throw new ToolchainError(
      `Swift tasks run on Linux or macOS; this host is ${process.platform}.`
    );
  const probe = run(
    invocation.command,
    [...invocation.prefix, '--version'],
    invocation.env
  );
  if (probe.status !== 0)
    throw new ToolchainError(
      host === 'linux'
        ? `Cannot run the pinned Swift ${pins.swift} through mise (\`mise exec -- swift --version\` failed):\n${probe.stdout}\nInstall mise (README.md#laptop) and run \`mise install swift\`.`
        : `Cannot run Xcode's swift:\n${probe.stdout}`
    );
  const version = parseSwiftVersion(probe.stdout);
  if (version !== normalizeVersion(pins.swift))
    throw new ToolchainError(
      host === 'macos'
        ? `Xcode ${pins.xcode} ships Swift ${version ?? '(unknown)'}, but mise.toml pins swift ${pins.swift}. Pin the Swift that Xcode ${pins.xcode} ships, so Linux and Apple builds use one compiler.`
        : `mise ran Swift ${version ?? '(unknown)'}, but mise.toml pins swift ${pins.swift}. Run \`mise install swift\`.`
    );
  return invocation;
}

type DeviceType = { readonly name: string; readonly identifier: string };

type SimulatorRuntime = {
  readonly identifier: string;
  readonly version: string;
  readonly name: string;
  readonly isAvailable: boolean;
  readonly supportedDeviceTypes: readonly DeviceType[];
};

function isDeviceType(value: unknown): value is DeviceType {
  return (
    isRecord(value) &&
    typeof value['name'] === 'string' &&
    typeof value['identifier'] === 'string'
  );
}

function isSimulatorRuntime(value: unknown): value is SimulatorRuntime {
  if (!isRecord(value)) return false;
  const devices = value['supportedDeviceTypes'];
  return (
    typeof value['identifier'] === 'string' &&
    typeof value['version'] === 'string' &&
    typeof value['name'] === 'string' &&
    typeof value['isAvailable'] === 'boolean' &&
    Array.isArray(devices) &&
    devices.every(isDeviceType)
  );
}

function simulatorRuntimes(text: string): readonly SimulatorRuntime[] {
  const listed: unknown = JSON.parse(text);
  if (!isRecord(listed))
    throw new TypeError('`simctl list runtimes -j` has an unexpected shape');
  const runtimes = listed['runtimes'];
  if (!Array.isArray(runtimes) || !runtimes.every(isSimulatorRuntime)) {
    throw new ToolchainError(
      '`simctl list runtimes -j` returned no runtime list'
    );
  }
  return runtimes;
}

export function resolveSimulator(
  developerDir: string,
  pins: ToolchainPins = readPins()
): { readonly runtime: string; readonly deviceType: string } {
  const listed = run('xcrun', ['simctl', 'list', 'runtimes', '-j'], {
    ...process.env,
    DEVELOPER_DIR: developerDir,
  });
  if (listed.status !== 0)
    throw new ToolchainError(
      `\`simctl list runtimes\` failed:\n${listed.stdout}`
    );
  const runtimes = simulatorRuntimes(listed.stdout);
  const runtime = runtimes.find(
    (candidate) =>
      candidate.isAvailable &&
      candidate.name.startsWith('iOS ') &&
      candidate.version === pins.simulatorRuntime
  );
  if (runtime === undefined)
    throw new ToolchainError(
      `The iOS ${pins.simulatorRuntime} simulator runtime is not installed (mise.toml [vars] ios_simulator_runtime). Installed: ${
        runtimes
          .filter((r) => r.name.startsWith('iOS '))
          .map((r) => r.version)
          .join(', ') || 'none'
      }. Install it with \`xcodebuild -downloadPlatform iOS\` from Xcode ${pins.xcode}.`
    );
  const device = runtime.supportedDeviceTypes.find(
    (type) => type.name === pins.simulatorDevice
  );
  if (device === undefined)
    throw new ToolchainError(
      `iOS ${pins.simulatorRuntime} has no "${pins.simulatorDevice}" simulator (mise.toml [vars] ios_simulator_device). It offers: ${runtime.supportedDeviceTypes.map((t) => t.name).join(', ')}.`
    );
  return { runtime: runtime.identifier, deviceType: device.identifier };
}

export async function withToolchain(
  label: string,
  body: () => Promise<number> | number
): Promise<never> {
  try {
    process.exit(await body());
  } catch (error) {
    if (!(error instanceof ToolchainError)) throw error;
    console.error(`${label}: ${error.message}`);
    process.exit(1);
  }
}
