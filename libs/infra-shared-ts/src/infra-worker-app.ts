/**
 * The Worker application as wrangler deploys it: what one Worker carries
 * besides its code (static assets, Durable Objects, schedules, telemetry).
 * Read from the parsed `wrangler.toml`; OpenTofu only routes hostnames to
 * it, so this is the one part of the runtime the stacks do not declare. Pure.
 */

import { z } from 'zod';
import { cronText } from './infra-delivery';

export type WorkerFeature = {
  readonly kind: 'assets' | 'durable-object' | 'cron' | 'telemetry';
  readonly title: string;
  readonly detail: string;
  /** Holds data between requests (a SQLite-backed Durable Object). */
  readonly stateful: boolean;
};

export type WorkerApp = {
  readonly file: string;
  readonly main: string;
  readonly features: readonly WorkerFeature[];
};

const Wrangler = z.looseObject({
  main: z.string(),
  assets: z
    .looseObject({
      binding: z.string().optional(),
      not_found_handling: z.string().optional(),
    })
    .optional(),
  durable_objects: z
    .looseObject({
      bindings: z.array(
        z.looseObject({ name: z.string(), class_name: z.string() })
      ),
    })
    .optional(),
  migrations: z
    .array(
      z.looseObject({ new_sqlite_classes: z.array(z.string()).optional() })
    )
    .optional(),
  triggers: z.looseObject({ crons: z.array(z.string()).optional() }).optional(),
  observability: z
    .looseObject({
      traces: z.looseObject({ enabled: z.boolean().optional() }).optional(),
      logs: z.looseObject({ enabled: z.boolean().optional() }).optional(),
    })
    .optional(),
});

export function workerAppOf(file: string, doc: unknown): WorkerApp {
  const w = Wrangler.parse(doc);
  const sqlite = new Set(
    (w.migrations ?? []).flatMap((m) => m.new_sqlite_classes ?? [])
  );
  const features: WorkerFeature[] = [];
  if (w.assets !== undefined) {
    features.push({
      kind: 'assets',
      title: 'Static assets',
      detail: [w.assets.binding, w.assets.not_found_handling]
        .filter(Boolean)
        .join(' · '),
      stateful: false,
    });
  }
  for (const binding of w.durable_objects?.bindings ?? []) {
    const holds = sqlite.has(binding.class_name);
    features.push({
      kind: 'durable-object',
      title: `Durable Object ${binding.name}`,
      detail: `${binding.class_name}${holds ? ' · SQLite' : ''}`,
      stateful: holds,
    });
  }
  for (const cron of w.triggers?.crons ?? []) {
    features.push({
      kind: 'cron',
      title: 'Scheduled run',
      detail: cronText(cron),
      stateful: false,
    });
  }
  const signals = [
    w.observability?.traces?.enabled ? 'traces' : null,
    w.observability?.logs?.enabled ? 'logs' : null,
  ].filter((s): s is string => s !== null);
  if (signals.length > 0) {
    features.push({
      kind: 'telemetry',
      title: 'Workers observability',
      detail: signals.join(' + '),
      stateful: false,
    });
  }
  return { file, main: w.main, features };
}
