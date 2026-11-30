# The restore drill: twice a week, Infra (`infra.yml`, job
# `infra-restore-drill`) proves the newest backup of this environment's
# database can be brought back. It applies this stack, which restores that
# backup into a new branch apart from the live one; checks the copy holds
# what the live database holds (libs/infra-server-ts/scripts/restore-drill.ts);
# then always destroys this stack again.
#
# The branch is a disposable copy, so policy/stateful.rego lets this stack
# (and only this stack: tofu.ts marks its plans `restore_drill`) delete it
# and its role. It is never deletion-protected. It is the smallest size
# (`PS_DEV_AWS_ARM`, as in modules/database), billed only while a drill runs.
#
# PlanetScale backs every branch up on its default schedule (every 12 hours,
# kept for 2 days), so this stack declares no backup policy.

locals {
  database    = "${var.project}-${var.suffix}-pg"
  live_branch = "main"

  # ISO-8601 UTC timestamps sort as text; the id breaks a tie.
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

# Reads the copy; it changes nothing.
resource "planetscale_postgres_branch_role" "drill_read" {
  organization    = var.planetscale.organization
  database        = local.database
  branch          = planetscale_postgres_branch.drill.name
  name            = "drill_read"
  inherited_roles = ["pg_read_all_data"]
}

locals {
  drill_host = regex(
    "^[^:/]+",
    replace(replace(planetscale_postgres_branch_role.drill_read.access_host_url, "/^postgres(?:ql)?:\\/\\//", ""), "/^[^@/]+@/", ""),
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
  value       = planetscale_postgres_branch.drill.name
}

output "database" {
  description = "The PlanetScale database the copy belongs to."
  value       = local.database
}

output "read_url" {
  description = "Read-only connection to the copy."
  value       = "postgresql://${urlencode(planetscale_postgres_branch_role.drill_read.username)}:${urlencode(planetscale_postgres_branch_role.drill_read.password)}@${local.drill_host}:5432/postgres?sslmode=verify-full"
  sensitive   = true
}
