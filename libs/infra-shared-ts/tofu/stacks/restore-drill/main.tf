module "names" {
  source  = "../../modules/naming"
  project = var.project
  suffix  = var.suffix
}

locals {
  database    = module.names.database
  live_branch = "main"

  successful = data.planetscale_postgres_branch_backups.live.data
  newest_key = length(local.successful) == 0 ? null : reverse(sort([
    for backup in local.successful : "${backup.started_at}|${backup.id}"
  ]))[0]
  newest = local.newest_key == null ? null : one([
    for backup in local.successful : backup
    if "${backup.started_at}|${backup.id}" == local.newest_key
  ])
}

data "planetscale_postgres_branch_backups" "live" {
  organization = var.planetscale.organization
  database     = local.database
  branch       = local.live_branch
  state        = "success"
}

resource "planetscale_postgres_branch" "drill" {
  count = var.copy ? 1 : 0

  organization       = var.planetscale.organization
  database           = local.database
  name               = "restore-drill"
  parent_branch      = local.live_branch
  region             = var.planetscale.region
  cluster_size       = "PS_DEV_AWS_ARM"
  backup_id          = try(local.newest.id, null)
  deletion_protected = false

  lifecycle {
    precondition {
      condition     = local.newest != null
      error_message = "${local.database}/${local.live_branch} has no successful backup to restore."
    }
  }
}

resource "planetscale_postgres_branch_role" "drill_read" {
  count = var.copy ? 1 : 0

  organization    = var.planetscale.organization
  database        = local.database
  branch          = planetscale_postgres_branch.drill[0].name
  name            = "drill_read"
  inherited_roles = ["pg_read_all_data"]
}

locals {
  drill_role = one(planetscale_postgres_branch_role.drill_read)
  drill_host = local.drill_role == null ? null : regex(
    "^[^:/]+",
    replace(replace(local.drill_role.access_host_url, "/^postgres(?:ql)?:\\/\\//", ""), "/^[^@/]+@/", ""),
  )
}

output "backup_id" {
  description = "The backup the copy was restored from."
  value       = try(local.newest.id, null)
}

output "backup_started_at" {
  description = "When that backup started: the moment the copy shows the live database at."
  value       = try(local.newest.started_at, null)
}

output "branch" {
  description = "The copy's branch name."
  value       = one(planetscale_postgres_branch.drill[*].name)
}

output "database" {
  description = "The PlanetScale database the copy belongs to."
  value       = local.database
}

output "read_url" {
  description = "Read-only connection to the copy."
  value       = local.drill_role == null ? null : "postgresql://${urlencode(local.drill_role.username)}:${urlencode(local.drill_role.password)}@${local.drill_host}:5432/postgres?sslmode=verify-full"
  sensitive   = true
}
