variable "project" {
  type        = string
  description = "Project slug shared by every resource name: the product identity's technical namespace."
}

variable "suffix" {
  type        = string
  description = "Environment suffix appended to account-scoped names (e.g. `production`)."
}

locals {
  patterns = jsondecode(file("${path.module}/patterns.json"))
  names = {
    for key, pattern in local.patterns :
    key => replace(replace(pattern, "{project}", var.project), "{suffix}", var.suffix)
  }
}

output "bucket" {
  value = local.names.bucket
}

output "s3_token" {
  value = local.names.s3_token
}

output "traces_write_policy" {
  value = local.names.traces_write_policy
}

output "traces_read_policy" {
  value = local.names.traces_read_policy
}

output "database" {
  value = local.names.database
}

output "traces_management_policy" {
  value = local.names.traces_management_policy
}

output "hyperdrive" {
  value = local.names.hyperdrive
}
