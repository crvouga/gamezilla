locals {
  envs = var.envs
}

# STATEFUL: a secrets environment holds the environment's secrets. Deleting
# an env file alone never deletes it (the plan policy refuses); tearing the
# environment down first (`bun run infra:destroy`) does.
resource "infisical_project_environment" "this" {
  for_each = local.envs

  project_id = var.infisical.project_id
  slug       = each.key
  name       = each.value.display_name
}

# Account-wide credentials (stacks/foundation/secrets.json `shared`) live once
# in the shared environment (created by bootstrap); every environment reads
# them through this import. A local copy of one would shadow the import —
# `secrets-reconcile-shared` removes those.
resource "infisical_secret_import" "shared" {
  for_each = local.envs

  project_id              = var.infisical.project_id
  environment_slug        = infisical_project_environment.this[each.key].slug
  folder_path             = "/"
  import_environment_slug = var.infisical.shared_env
  import_folder_path      = "/"
  # A live link (not a one-time copy): rotating a shared value reaches every env.
  is_replication = false
}

# The OAuth callback relay is retired: `auth.<domain>` is a custom domain on
# production's Worker now (stacks/edge, env-file `hosts.auth`). Forget the
# relay's binding instead of deleting it. Release applies this stack before
# production deploys, so a delete would leave the hostname unserved until
# production's edge apply re-attached it. Forgotten, the relay keeps serving
# it until that edge apply attaches the hostname to production, which
# re-points it in one call. Production's worker retirement then deletes the
# relay script (`worker.retire`).
removed {
  from = module.auth_relay_edge
  lifecycle {
    destroy = false
  }
}

# The static Storybook site (`apps/storybook-ts`, an assets-only Worker deployed
# by the Release workflow's Storybook job beside this apply; a fleet built from
# nothing binds it once that job has run). Global: one Storybook for the
# product, built from main, not one per environment.
data "cloudflare_zone" "storybook" {
  filter = {
    name    = var.storybook.zone_name
    account = { id = var.storybook.account_id }
  }
}

module "storybook_edge" {
  source     = "../../modules/edge"
  account_id = var.storybook.account_id
  zone_id    = data.cloudflare_zone.storybook.zone_id
  domains = {
    storybook = { hostname = var.storybook.hostname, service = var.storybook.worker }
  }
}
