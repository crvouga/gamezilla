import patterns from '../tofu/modules/naming/patterns.json';
import type { EnvFile } from './env-file';
import { GLOBAL } from './global';

export type ResourceNames = Readonly<
  Record<keyof typeof patterns | 'worker', string>
>;

export function envResourceNames(env: EnvFile): ResourceNames {
  return {
    ...resourceNames(GLOBAL.project, env.suffix),
    worker: env.worker.name,
  };
}

export function resourceNames(
  project: string,
  suffix: string
): Readonly<Record<keyof typeof patterns, string>> {
  const render = (pattern: string): string =>
    pattern.replaceAll('{project}', project).replaceAll('{suffix}', suffix);
  return {
    bucket: render(patterns.bucket),
    database: render(patterns.database),
    s3_token: render(patterns.s3_token),
    traces_write_policy: render(patterns.traces_write_policy),
    traces_read_policy: render(patterns.traces_read_policy),
    traces_management_policy: render(patterns.traces_management_policy),
    hyperdrive: render(patterns.hyperdrive),
  };
}
