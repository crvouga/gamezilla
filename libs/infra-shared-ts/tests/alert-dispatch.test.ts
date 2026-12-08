import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Env, evaluate } from '@libs/infra-shared-ts/hcl-eval';
import { parseConfig } from '@libs/infra-shared-ts/hcl-parse';
import type { Value } from '@libs/infra-shared-ts/hcl-value';
import { sourceFiles } from '@libs/infra-shared-ts/infra-source';

const MODULE = join(import.meta.dir, '../tofu/modules/alert-routing');
const BOOTSTRAP = join(import.meta.dir, '../tofu/stacks/bootstrap');

type Config = ReturnType<typeof parseConfig>;
type Body = Config['blocks'][number]['body'];

function configOf(path: string): Config {
  return parseConfig(readFileSync(path, 'utf8'));
}

function resource(config: Config, type: string, name: string): Body {
  const block = config.blocks.find(
    (b) => b.type === 'resource' && b.labels[0] === type && b.labels[1] === name
  );
  if (block === undefined) throw new Error(`no ${type}.${name}`);
  return block.body;
}

function nested(body: Body, type: string): Body[] {
  return body.blocks.filter((b) => b.type === type).map((b) => b.body);
}

function only(bodies: Body[], what: string): Body {
  const [first] = bodies;
  if (first === undefined || bodies.length !== 1) throw new Error(what);
  return first;
}

const config = configOf(join(MODULE, 'main.tf'));
const dispatch = { repository: 'o/r', token: 'ghp_token' };

function envWith(value: Value): { env: Env; local: Record<string, Value> } {
  const local: Record<string, Value> = {};
  const env: Env = {
    names: { local, var: { brand_name: 'X', dispatch: value } },
    files: sourceFiles(new Map()),
  };
  for (const block of config.blocks.filter((b) => b.type === 'locals')) {
    for (const [name, expression] of block.body.attributes) {
      local[name] = evaluate(expression, env);
    }
  }
  return { env, local };
}

function attribute(body: Body, name: string, env: Env): Value {
  const expression = body.attributes.get(name);
  if (expression === undefined) throw new Error(`no ${name}`);
  return evaluate(expression, env);
}

const { env, local } = envWith(dispatch);
const payload = String(local['dispatch_payload']);

test('the dispatch payload is built with JSON functions, never by pasting values between quotes', () => {
  expect(payload.match(/{{/g)?.length).toBe(payload.match(/}}/g)?.length);
  expect(payload).toContain('data.ToJSON');
  expect(payload).toContain('range .Alerts');
  expect(payload).not.toMatch(/[{,]\s*"[a-z_]+"\s*:/);
  expect(payload).not.toContain('{{ .Labels');
});

test('the dispatch payload carries the event type and every alert with all labels and annotations', () => {
  expect(payload).toContain('"event_type" "grafana-alert"');
  expect(payload).toContain('"client_payload" (coll.Dict "version" 1');
  expect(payload).toContain('"status" .Status "alerts" $alerts');
  for (const field of [
    '"status" .Status',
    '"fingerprint" .Fingerprint',
    '"startsAt" .StartsAt',
    '"endsAt" .EndsAt',
    '"labels" .Labels',
    '"annotations" .Annotations',
  ]) {
    expect(payload).toContain(field);
  }
  const clientPayload = /"client_payload" \(coll\.Dict ([^)]*)\)/.exec(
    payload
  )?.[1];
  const keys = [...(clientPayload ?? '').matchAll(/"([a-z_]+)" /g)].map(
    (m) => m[1]
  );
  expect(keys).toEqual(['version', 'status', 'alerts']);
  expect(keys.length).toBeLessThanOrEqual(10);
});

test('the GitHub contact point posts the payload to repository_dispatch with a bearer token and resolves included', () => {
  const contact = resource(config, 'grafana_contact_point', 'github');
  expect(attribute(contact, 'count', envWith(dispatch).env)).toBe(1);
  expect(attribute(contact, 'count', envWith(null).env)).toBe(0);
  expect(attribute(contact, 'name', env)).toBe('GitHub dispatch');
  const webhook = only(nested(contact, 'webhook'), 'one webhook');
  expect(attribute(webhook, 'url', env)).toBe(
    'https://api.github.com/repos/o/r/dispatches'
  );
  expect(attribute(webhook, 'http_method', env)).toBe('POST');
  expect(attribute(webhook, 'authorization_scheme', env)).toBe('Bearer');
  expect(attribute(webhook, 'authorization_credentials', env)).toBe(
    'ghp_token'
  );
  expect(attribute(webhook, 'disable_resolve_message', env)).toBe(false);
  expect(attribute(webhook, 'max_alerts', env)).toBe(10);
  expect(attribute(webhook, 'headers', env)).toEqual({
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  });
  const template = only(nested(webhook, 'payload'), 'one payload');
  expect(attribute(template, 'template', env)).toBe(payload);
});

test('the policy sends page and push alerts to GitHub first and continues to Grafana IRM, only when dispatch is set', () => {
  const policy = resource(config, 'grafana_notification_policy', 'this');
  expect(policy.attributes.get('contact_point')).toBeDefined();
  const [dynamic] = policy.blocks;
  expect(dynamic?.type).toBe('dynamic');
  expect(dynamic?.labels).toEqual(['policy']);
  const content = only(nested(dynamic?.body ?? policy, 'content'), 'content');
  const matcher = only(nested(content, 'matcher'), 'matcher');
  expect(attribute(matcher, 'label', env)).toBe('route');
  expect(attribute(matcher, 'match', env)).toBe('=~');
  expect(attribute(matcher, 'value', env)).toBe('page|push');
  expect(attribute(content, 'continue', env)).toBe(true);
  expect(attribute(content, 'group_by', env)).toEqual([
    'environment',
    'slo',
    'alertname',
  ]);
  expect(attribute(content, 'group_wait', env)).toBe('0s');
  expect(attribute(content, 'group_interval', env)).toBe('1m');
  expect(attribute(content, 'repeat_interval', env)).toBe('4h');
  const children = policy.blocks.filter((b) =>
    ['policy', 'dynamic'].includes(b.type)
  );
  expect(children.map((b) => b.type)).toEqual(['dynamic', 'policy']);
  const irm = children[1]?.body ?? policy;
  expect(attribute(irm, 'group_by', env)).toEqual([
    'environment',
    'route',
    'capability',
    'alertname',
  ]);
  expect(irm.attributes.has('continue')).toBe(false);
});

test('the stack passes the dispatch token only when it is set, so the policy tree is unchanged without it', () => {
  const alerting = readFileSync(join(BOOTSTRAP, 'alerting.tf'), 'utf8');
  expect(alerting).toContain(
    'dispatch_ready = nonsensitive(var.alert_dispatch_token != null)'
  );
  expect(alerting).toMatch(
    /dispatch = local\.dispatch_ready \? \{\s+repository = "\$\{var\.github\.owner\}\/\$\{var\.github\.repo\}"\s+token\s+= var\.alert_dispatch_token\s+\} : null/
  );
  const variable = configOf(join(BOOTSTRAP, 'variables.tf')).blocks.find(
    (b) => b.type === 'variable' && b.labels[0] === 'alert_dispatch_token'
  );
  expect(variable?.body.attributes.get('sensitive')).toBeDefined();
  expect(variable?.body.attributes.get('default')).toBeDefined();
  const terraform = readFileSync(join(BOOTSTRAP, 'terraform.tf'), 'utf8');
  expect(terraform).toContain('version = "~> 4.50"');
});
