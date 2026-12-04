// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  requireBoolean,
  requireNumber,
  requireRecord,
  requireString,
} from './json-shape';
import { nullableOf, numbersOf, oneOf } from './stack-json-fields';
import type { StackOptions } from './stack-options';
import type { StackPlan } from './stack-plan';

export function stackRootDir(repoRoot: string): string {
  return join(repoRoot, '.cache', 'localhost-stack');
}

export function planPath(repoRoot: string, instanceId: string): string {
  return join(stackRootDir(repoRoot), instanceId, 'plan.json');
}

export function readPlan(repoRoot: string, instanceId: string): StackPlan {
  const path = planPath(repoRoot, instanceId);
  if (!existsSync(path)) {
    throw new Error(
      `no plan for stack instance '${instanceId}' — \`dev:prepare\` writes it (${path})`
    );
  }
  return parseStackPlan(JSON.parse(readFileSync(path, 'utf8')));
}

function parseStoredOptions(value: unknown): StackOptions {
  const options = requireRecord(value, 'stack plan options');
  return {
    instanceId: requireString(options['instanceId'], 'options.instanceId'),
    apiNodes: requireNumber(options['apiNodes'], 'options.apiNodes'),
    syntheticPopulationWorkers: requireNumber(
      options['syntheticPopulationWorkers'],
      'options.syntheticPopulationWorkers'
    ),
    skipLocalSeed: requireBoolean(
      options['skipLocalSeed'],
      'options.skipLocalSeed'
    ),
    withS3: requireBoolean(options['withS3'], 'options.withS3'),
    observabilityBackend: oneOf(
      options['observabilityBackend'],
      ['native', 'lgtm', 'off'] as const,
      'options.observabilityBackend'
    ),
    withWeb: requireBoolean(options['withWeb'], 'options.withWeb'),
    webPort: nullableOf(options['webPort'], requireNumber, 'options.webPort'),
    frozenWeb: requireBoolean(options['frozenWeb'], 'options.frozenWeb'),
    testHooks: requireBoolean(options['testHooks'], 'options.testHooks'),
    keepData: requireBoolean(options['keepData'], 'options.keepData'),
    productionDatabase: requireBoolean(
      options['productionDatabase'],
      'options.productionDatabase'
    ),
    edgeLatencyMs: requireNumber(
      options['edgeLatencyMs'],
      'options.edgeLatencyMs'
    ),
    idpStateMode: oneOf(
      options['idpStateMode'],
      ['memory', 'instance', 'path'] as const,
      'options.idpStateMode'
    ),
    idpStatePath: nullableOf(
      options['idpStatePath'],
      requireString,
      'options.idpStatePath'
    ),
  };
}

function parseObservabilityPorts(value: unknown) {
  const ports = requireRecord(value, 'stack plan observability ports');
  return {
    collector: requireNumber(
      ports['collector'],
      'ports.observability.collector'
    ),
    tempo: requireNumber(ports['tempo'], 'ports.observability.tempo'),
    grafana: requireNumber(ports['grafana'], 'ports.observability.grafana'),
  };
}

function parsePorts(value: unknown): StackPlan['ports'] {
  const ports = requireRecord(value, 'stack plan ports');
  const number = (key: string) => requireNumber(ports[key], `ports.${key}`);
  const optionalNumber = (key: string) =>
    nullableOf(ports[key], requireNumber, `ports.${key}`);
  return {
    api: number('api'),
    google: number('google'),
    apple: number('apple'),
    billing: number('billing'),
    web: optionalNumber('web'),
    postgres: number('postgres'),
    openAi: number('openAi'),
    s3: number('s3'),
    observability: parseObservabilityPorts(ports['observability']),
    apiNodes: numbersOf(ports['apiNodes'], 'ports.apiNodes'),
    population: numbersOf(ports['population'], 'ports.population'),
  };
}

export function parseStackPlan(value: unknown): StackPlan {
  const plan = requireRecord(value, 'stack plan');
  return {
    options: parseStoredOptions(plan['options']),
    dataDir: requireString(plan['dataDir'], 'stack plan dataDir'),
    apiOrigin: requireString(plan['apiOrigin'], 'stack plan apiOrigin'),
    webOrigin: nullableOf(
      plan['webOrigin'],
      requireString,
      'stack plan webOrigin'
    ),
    ports: parsePorts(plan['ports']),
  };
}
