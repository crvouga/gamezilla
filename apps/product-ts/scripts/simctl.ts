// @io-wall-ok filesystem process

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  requireArray,
  requireBoolean,
  requireRecord,
  requireString,
} from './json-shape';
import { reconcileAction } from './reconcile-sim';
import { isProjectSimName } from './sim-project';
import type { SimSpecEntry } from './sim-spec';

export type SimDeviceRecord = {
  readonly udid: string;
  readonly name: string;
  readonly state: string;
  readonly deviceTypeIdentifier: string;
  readonly runtimeIdentifier: string;
};

type SimDeviceJson = {
  udid: string;
  name: string;
  state: string;
  deviceTypeIdentifier: string;
};

type SimRuntimeJson = {
  identifier: string;
  platform: string;
  isAvailable: boolean;
};

function log(message: string): void {
  process.stderr.write(`[sims:setup] ${message}\n`);
}

function captureJson<T>(
  cmd: string,
  args: string[],
  read: (json: unknown) => T
): T {
  const raw = execFileSync(cmd, args, { encoding: 'utf8' });
  return read(JSON.parse(raw));
}

function readSimDevice(value: unknown): SimDeviceJson {
  const row = requireRecord(value, 'a simulator device');
  return {
    udid: requireString(row['udid'], 'a simulator udid'),
    name: requireString(row['name'], 'a simulator name'),
    state: requireString(row['state'], 'a simulator state'),
    deviceTypeIdentifier: requireString(
      row['deviceTypeIdentifier'],
      'a simulator device type'
    ),
  };
}

function readDeviceList(json: unknown): Record<string, SimDeviceJson[]> {
  const devices = requireRecord(
    requireRecord(json, 'simctl device list')['devices'],
    'simctl devices'
  );
  return Object.fromEntries(
    Object.entries(devices).map(([runtime, list]) => [
      runtime,
      requireArray(list, `devices of ${runtime}`).map(readSimDevice),
    ])
  );
}

function readSimRuntime(value: unknown): SimRuntimeJson {
  const row = requireRecord(value, 'a simulator runtime');
  return {
    identifier: requireString(row['identifier'], 'a runtime identifier'),
    platform: requireString(row['platform'], 'a runtime platform'),
    isAvailable: requireBoolean(row['isAvailable'], 'a runtime availability'),
  };
}

function readRuntimes(json: unknown): SimRuntimeJson[] {
  const runtimes = requireRecord(json, 'simctl runtime list')['runtimes'];
  return requireArray(runtimes, 'simctl runtimes').map(readSimRuntime);
}

function readDeviceTypeIds(json: unknown): string[] {
  const types = requireRecord(json, 'simctl device type list')['devicetypes'];
  return requireArray(types, 'simctl device types').map((value) =>
    requireString(
      requireRecord(value, 'a device type')['identifier'],
      'a device type identifier'
    )
  );
}

export function listDevices(): SimDeviceRecord[] {
  const devices = captureJson(
    'xcrun',
    ['simctl', 'list', 'devices', 'available', '--json'],
    readDeviceList
  );
  const rows: SimDeviceRecord[] = [];
  for (const [runtimeIdentifier, list] of Object.entries(devices)) {
    for (const device of list) {
      rows.push({
        udid: device.udid,
        name: device.name,
        state: device.state,
        deviceTypeIdentifier: device.deviceTypeIdentifier,
        runtimeIdentifier,
      });
    }
  }
  return rows;
}

export function listDeviceTypeIds(): string[] {
  return captureJson(
    'xcrun',
    ['simctl', 'list', 'devicetypes', '--json'],
    readDeviceTypeIds
  );
}

export function listAvailableIosRuntimeIds(): string[] {
  const runtimes = captureJson(
    'xcrun',
    ['simctl', 'list', 'runtimes', 'available', '--json'],
    readRuntimes
  );
  return runtimes
    .filter((row) => row.platform === 'iOS' && row.isAvailable)
    .map((row) => row.identifier);
}

export function assertSimSpecPrerequisites(
  spec: readonly SimSpecEntry[]
): void {
  const deviceTypes = new Set(listDeviceTypeIds());
  const runtimes = new Set(listAvailableIosRuntimeIds());

  for (const entry of spec) {
    if (entry.platform !== 'ios') {
      throw new Error(
        `Unsupported platform "${entry.platform}" for sim "${entry.id}". Only "ios" is implemented.`
      );
    }
    if (!deviceTypes.has(entry.deviceType)) {
      throw new Error(
        `Device type "${entry.deviceType}" for sim "${entry.id}" is not installed.\n` +
          `Install it via Xcode → Settings → Platforms, or update SIM_SPEC.\n` +
          `Available device types:\n${[...deviceTypes].sort().join('\n')}`
      );
    }
    if (!runtimes.has(entry.runtime)) {
      throw new Error(
        `Runtime "${entry.runtime}" for sim "${entry.id}" is not available.\n` +
          `Install it via Xcode → Settings → Platforms, or update SIM_SPEC.\n` +
          `Available iOS runtimes:\n${[...runtimes].sort().join('\n')}`
      );
    }
  }
}

export function findDeviceByName(name: string): SimDeviceRecord | undefined {
  return listDevices().find((device) => device.name === name);
}

function coreSimulatorDataDir(udid: string): string {
  return join(
    homedir(),
    'Library',
    'Developer',
    'CoreSimulator',
    'Devices',
    udid,
    'data'
  );
}

export function isSimDataPresent(udid: string): boolean {
  return existsSync(coreSimulatorDataDir(udid));
}

export function listProjectDevices(): SimDeviceRecord[] {
  return listDevices().filter((device) => isProjectSimName(device.name));
}

export function createDevice(
  name: string,
  deviceType: string,
  runtime: string
): string {
  return execFileSync(
    'xcrun',
    ['simctl', 'create', name, deviceType, runtime],
    { encoding: 'utf8' }
  ).trim();
}

export function shutdownDevice(udid: string): void {
  try {
    execFileSync('xcrun', ['simctl', 'shutdown', udid], { stdio: 'pipe' });
  } catch (error) {
    log(`could not shut down ${udid}: ${errorMessage(error)}`);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function deleteDevice(udid: string): void {
  execFileSync('xcrun', ['simctl', 'delete', udid], { stdio: 'inherit' });
}

export function reconcileSim(entry: SimSpecEntry): SimDeviceRecord {
  const existing = findDeviceByName(entry.name);
  const dataPresent =
    existing === undefined ? true : isSimDataPresent(existing.udid);
  const action = reconcileAction(entry, existing, { dataPresent });

  if (action === 'reuse' && existing !== undefined) {
    log(`Reusing "${entry.name}" (${existing.udid}, state=${existing.state}).`);
    return existing;
  }

  if (action === 'recreate' && existing !== undefined) {
    if (!dataPresent) {
      log(
        `Recreating "${entry.name}" — device data missing on disk (${existing.udid}).`
      );
    } else {
      log(
        `Recreating "${entry.name}" — type/runtime changed (${existing.deviceTypeIdentifier} / ${existing.runtimeIdentifier}).`
      );
    }
    if (existing.state === 'Booted') {
      shutdownDevice(existing.udid);
    }
    deleteDevice(existing.udid);
  }

  log(`Creating "${entry.name}" (${entry.deviceType} on ${entry.runtime})…`);
  const udid = createDevice(entry.name, entry.deviceType, entry.runtime);
  log(`Created "${entry.name}" (${udid}).`);
  return {
    udid,
    name: entry.name,
    state: 'Shutdown',
    deviceTypeIdentifier: entry.deviceType,
    runtimeIdentifier: entry.runtime,
  };
}
