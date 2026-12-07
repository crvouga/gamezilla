locals {
  state_secret_names = jsondecode(file("${path.module}/../foundation/secrets.json")).bootstrap
  state_secret_values = {
    TOFU_STATE_ACCESS_KEY_ID     = module.state.access_key_id
    TOFU_STATE_SECRET_ACCESS_KEY = module.state.secret_access_key
  }
}

module "state" {
  source     = "../../modules/state"
  account_id = var.state.account_id
  bucket     = var.state.bucket
}

resource "github_actions_environment_secret" "state" {
  for_each = toset(local.state_secret_names)

  repository      = var.github.repo
  environment     = "production"
  secret_name     = each.key
  plaintext_value = local.state_secret_values[each.key]

  depends_on = [module.repository]
}

module "trace_stack" {
  source = "../../modules/trace-stack"
  slug   = var.grafana.stack_slug
  region = var.grafana.region
}

module "repository" {
  source                 = "../../modules/repository"
  name                   = var.github.repo
  owner_is_organization  = var.github.owner_is_organization
  settings               = var.github.settings
  environments           = var.github.environments
  main_only_environments = ["production", "mobile-internal", "mobile-production"]
  variables              = {}
}

output "state_access_key_id" {
  value = module.state.access_key_id
}

output "state_secret_access_key" {
  value     = module.state.secret_access_key
  sensitive = true
}
