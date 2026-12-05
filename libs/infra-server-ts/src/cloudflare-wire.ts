import {
  dict,
  type Infer,
  list,
  num,
  optional,
  parseShape,
  shape,
  text,
} from './wire-shape.ts';

const deploymentVersion = shape({ version_id: text, percentage: num });

const deployment = shape({
  created_on: text,
  versions: list(deploymentVersion),
  annotations: optional(dict(text)),
});

export type Deployment = Infer<typeof deployment>;

const deploymentsResponse = shape({
  deployments: optional(list(deployment)),
});

export function deploymentsOf(response: unknown): readonly Deployment[] {
  return (
    parseShape(deploymentsResponse, response, 'Cloudflare deployments')
      .deployments ?? []
  );
}

const scheduleResponse = shape({
  schedules: optional(list(shape({ cron: text }))),
});

export function scheduledCrons(response: unknown): readonly string[] {
  return (
    parseShape(scheduleResponse, response, 'Cloudflare schedules').schedules ??
    []
  ).map((entry) => entry.cron);
}
