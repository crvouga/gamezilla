import { z } from 'zod';
import raw from '../tofu/global.tfvars.json';
import { resolveGlobalVars } from './tofu-vars';

const id = z.string().min(1);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);

export const globalFileSchema = z
  .object({
    project: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
    brand_name: z.string().min(1),
    state: z.object({ account_id: id, bucket: id }).strict(),
    shared_data: z.object({ account_id: id, bucket: slug }).strict(),
    infisical: z
      .object({
        org_id: id,
        project_id: id,
        project_slug: id,
        shared_env: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
      })
      .strict(),
    planetscale: z
      .object({
        organization: slug,
        region: id,
      })
      .strict(),
    grafana: z
      .object({
        stack_slug: z.string().regex(/^[a-z][a-z0-9]*$/),
        region: id,
      })
      .strict(),
    alerting: z
      .object({
        probes: z.array(id).min(1),
        irm_responder: id.nullable(),
      })
      .strict(),
    github: z
      .object({
        owner: id,
        owner_id: z.string().regex(/^[1-9][0-9]*$/),
        owner_is_organization: z.boolean(),
        repo: id,
        repo_id: z.string().regex(/^[1-9][0-9]*$/),
        settings: z
          .object({
            visibility: z.enum(['private', 'public', 'internal']),
            homepage_url: z.union([z.literal(''), z.url()]),
            has_issues: z.boolean(),
            has_projects: z.boolean(),
            has_wiki: z.boolean(),
            has_discussions: z.boolean(),
            allow_forking: z.boolean(),
          })
          .strict(),
        environments: z.array(id),
      })
      .strict(),
    global_imports: z
      .object({
        infisical_environments: z.record(z.string(), id).optional(),
        shared_data: z.boolean().optional(),
        github_repository: id.optional(),
        github_variables: z.array(id).optional(),
        grafana_stack: id.optional(),
        grafana_objects: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type GlobalFile = z.infer<typeof globalFileSchema>;

export const GLOBAL_SOURCE: unknown = raw;

function parseGlobalFile(source: unknown): GlobalFile {
  const result = globalFileSchema.safeParse(resolveGlobalVars(source));
  if (result.success) return result.data;
  throw new Error(`tofu/global.tfvars.json: ${z.prettifyError(result.error)}`);
}

export const GLOBAL: GlobalFile = parseGlobalFile(GLOBAL_SOURCE);

export const GITHUB_REPOSITORY = `${GLOBAL.github.owner}/${GLOBAL.github.repo}`;
