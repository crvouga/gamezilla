# Everything an environment needs before any Worker code ships: object
# storage, the database and the secrets
# the Workers read. Runs first in the deploy chain (`@libs/infra#apply:foundation`).

locals {
  secret_names = jsondecode(file("${path.module}/secrets.json"))
}

module "names" {
  source  = "../../modules/naming"
  project = var.project
  suffix  = var.suffix
}

data "cloudflare_zone" "this" {
  filter = {
    name    = var.cloudflare.zone_name
    account = { id = var.cloudflare.account_id }
  }
}

module "object_store" {
  source      = "../../modules/object-store"
  account_id  = var.cloudflare.account_id
  bucket_name = module.names.bucket
  token_name  = module.names.s3_token
}

module "secrets" {
  source        = "../../modules/secrets"
  workspace_id  = var.infisical.project_id
  env_slug      = var.env
  human         = local.secret_names.human
  generated     = local.secret_names.generated
  regenerate    = var.secrets.regenerate
  placeholders  = local.secret_names.placeholders
  derived_names = local.secret_names.derived
  derived = {
    DATABASE_URL              = module.database.database_url
    HYPERDRIVE_ID             = module.database.hyperdrive_id
    API_URL                   = "https://${var.hosts.api}"
    VITE_API_URL              = "https://${var.hosts.api}"
    S3_BUCKET                 = module.object_store.bucket
    S3_ENDPOINT               = module.object_store.endpoint
    S3_REGION                 = module.object_store.region
    S3_ACCESS_KEY_ID          = module.object_store.access_key_id
    S3_SECRET_ACCESS_KEY      = module.object_store.secret_access_key
    OBS_READONLY_DATABASE_URL = module.database.obs_readonly_database_url
  }
}

module "database" {
  source          = "../../modules/database"
  organization    = var.planetscale.organization
  region          = var.planetscale.region
  database_name   = "${var.project}-${var.suffix}-pg"
  production      = var.protection == "production"
  account_id      = var.cloudflare.account_id
  hyperdrive_name = module.names.hyperdrive
}
