locals {
  envs = var.envs
}

resource "infisical_project_environment" "this" {
  for_each = local.envs

  project_id = var.infisical.project_id
  slug       = each.key
  name       = each.value.display_name
}

resource "infisical_secret_import" "shared" {
  for_each = local.envs

  project_id              = var.infisical.project_id
  environment_slug        = infisical_project_environment.this[each.key].slug
  folder_path             = "/"
  import_environment_slug = var.infisical.shared_env
  import_folder_path      = "/"
  is_replication          = false
}

removed {
  from = module.auth_relay_edge
  lifecycle {
    destroy = false
  }
}
