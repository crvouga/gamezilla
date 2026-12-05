terraform {
  required_providers {
    github = { source = "integrations/github" }
    random = { source = "hashicorp/random" }
  }
}

variable "repository" {
  type        = string
  description = "GitHub repository name."
}

variable "environment" {
  type        = string
  description = "GitHub Actions environment name (e.g. production or development)."
}

variable "generated" {
  type        = list(string)
  description = "Secret names minted once and stored in encrypted OpenTofu state."
}

variable "derived_names" {
  type        = list(string)
  description = "The exact set of names `derived` must provide (secrets.json)."
}

variable "variable_names" {
  type        = list(string)
  default     = []
  description = "Subset of derived names stored as non-sensitive GitHub Actions environment variables."
}

variable "derived" {
  type        = map(string)
  sensitive   = true
  description = "Name → value produced by another resource."
}

resource "terraform_data" "derived_names" {
  input = sort(var.derived_names)

  lifecycle {
    precondition {
      condition     = toset(nonsensitive(keys(var.derived))) == toset(var.derived_names)
      error_message = "The derived map does not match secrets.json `derived`."
    }
  }
}

resource "random_password" "generated_value" {
  for_each = toset(var.generated)

  length  = 43
  special = false
}

locals {
  generated_values = {
    for name in var.generated : name => random_password.generated_value[name].result
  }

  managed          = merge(local.generated_values, var.derived)
  variable_set     = toset(var.variable_names)
  secret_key_set   = setsubtract(nonsensitive(toset(keys(local.managed))), local.variable_set)
  variable_key_set = setintersection(nonsensitive(toset(keys(local.managed))), local.variable_set)
}

resource "github_actions_environment_secret" "managed" {
  for_each = local.secret_key_set

  repository      = var.repository
  environment     = var.environment
  secret_name     = each.key
  plaintext_value = local.managed[each.key]
}

resource "github_actions_environment_variable" "managed" {
  for_each = local.variable_key_set

  repository    = var.repository
  environment   = var.environment
  variable_name = each.key
  value         = nonsensitive(local.managed[each.key])
}

output "generated" {
  value     = local.generated_values
  sensitive = true
}
