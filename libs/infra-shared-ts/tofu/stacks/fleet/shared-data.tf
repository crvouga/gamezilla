resource "cloudflare_r2_bucket" "shared_data" {
  account_id = var.shared_data.account_id
  name       = var.shared_data.bucket

  lifecycle {
    prevent_destroy = true
  }
}

data "cloudflare_account_api_token_permission_groups_list" "shared_data" {
  for_each   = toset(["Workers R2 Storage Bucket Item Read", "Workers R2 Storage Bucket Item Write"])
  account_id = var.shared_data.account_id
  name       = each.key

  lifecycle {
    postcondition {
      condition     = length(self.result) == 1
      error_message = "Expected one R2 object permission group."
    }
  }
}

resource "cloudflare_account_token" "shared_data" {
  account_id = var.shared_data.account_id
  name       = "${var.project}-shared-data"
  policies = [{
    effect            = "allow"
    permission_groups = [for group in data.cloudflare_account_api_token_permission_groups_list.shared_data : { id = group.result[0].id }]
    resources = jsonencode({
      "com.cloudflare.edge.r2.bucket.${var.shared_data.account_id}_default_${cloudflare_r2_bucket.shared_data.name}" = "*"
    })
  }]
}

locals {
  secret_manifest         = jsondecode(file("${path.module}/../foundation/secrets.json"))
  shared_data_environment = "production"
  shared_data_names       = local.secret_manifest.shared_derived
  shared_data_var_names   = toset(local.secret_manifest.shared_derived_variables)
  shared_data_secret_keys = setsubtract(toset(local.shared_data_names), local.shared_data_var_names)
  shared_data_secret      = cloudflare_account_token.shared_data.value == null ? "" : sha256(cloudflare_account_token.shared_data.value)
  shared_data_values = {
    SHARED_DATA_BUCKET            = cloudflare_r2_bucket.shared_data.name
    SHARED_DATA_ENDPOINT          = "https://${var.shared_data.account_id}.r2.cloudflarestorage.com"
    SHARED_DATA_REGION            = "auto"
    SHARED_DATA_ACCESS_KEY_ID     = cloudflare_account_token.shared_data.id
    SHARED_DATA_SECRET_ACCESS_KEY = local.shared_data_secret
  }
}

resource "github_actions_environment_variable" "shared_data" {
  for_each = local.shared_data_var_names

  repository    = var.github.repo
  environment   = local.shared_data_environment
  variable_name = each.key
  value         = local.shared_data_values[each.key]
}

resource "github_actions_environment_secret" "shared_data" {
  for_each = nonsensitive(cloudflare_account_token.shared_data.value != null) ? local.shared_data_secret_keys : toset([])

  repository      = var.github.repo
  environment     = "production"
  secret_name     = each.key
  plaintext_value = local.shared_data_values[each.key]
}
