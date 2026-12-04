import { z } from 'zod';
import { cronText } from './infra-delivery';

export type WorkerFeature = {
  readonly kind: 'assets' | 'durable-object' | 'cron' | 'telemetry';
  readonly title: string;
  readonly detail: string;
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

type Wrangler = z.infer<typeof Wrangler>;

function assetFeatures(w: Wrangler): WorkerFeature[] {
  if (w.assets === undefined) return [];
  return [
    {
      kind: 'assets',
      title: 'Static assets',
      detail: [w.assets.binding, w.assets.not_found_handling]
        .filter(Boolean)
        .join(' · '),
      stateful: false,
    },
  ];
}

function durableObjectFeatures(w: Wrangler): WorkerFeature[] {
  const sqlite = new Set(
    (w.migrations ?? []).flatMap((m) => m.new_sqlite_classes ?? [])
  );
  return (w.durable_objects?.bindings ?? []).map((binding): WorkerFeature => {
    const holds = sqlite.has(binding.class_name);
    return {
      kind: 'durable-object',
      title: `Durable Object ${binding.name}`,
      detail: `${binding.class_name}${holds ? ' · SQLite' : ''}`,
      stateful: holds,
    };
  });
}

function cronFeatures(w: Wrangler): WorkerFeature[] {
  return (w.triggers?.crons ?? []).map(
    (cron): WorkerFeature => ({
      kind: 'cron',
      title: 'Scheduled run',
      detail: cronText(cron),
      stateful: false,
    })
  );
}

function telemetryFeatures(w: Wrangler): WorkerFeature[] {
  const signals = [
    w.observability?.traces?.enabled ? 'traces' : null,
    w.observability?.logs?.enabled ? 'logs' : null,
  ].filter((s): s is string => s !== null);
  if (signals.length === 0) return [];
  return [
    {
      kind: 'telemetry',
      title: 'Workers observability',
      detail: signals.join(' + '),
      stateful: false,
    },
  ];
}

export function workerAppOf(file: string, doc: unknown): WorkerApp {
  const w = Wrangler.parse(doc);
  return {
    file,
    main: w.main,
    features: [
      ...assetFeatures(w),
      ...durableObjectFeatures(w),
      ...cronFeatures(w),
      ...telemetryFeatures(w),
    ],
  };
}
