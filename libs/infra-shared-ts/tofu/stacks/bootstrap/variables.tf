# global.tfvars.json, then envs.tfvars.json (every env file)

variable "project" {
  type = string
}

variable "brand_name" {
  type        = string
  description = "The name people see (global.tfvars.json `{brand}`): alert routing and the app-shell check."
}

variable "envs" {
  type        = any
  description = "Every env file by name, resolved (envs.tfvars.json, written by libs/infra-server-ts/scripts/tofu.ts)."
}

variable "state" {
  type = object({
    account_id = string
    bucket     = string
  })
}

variable "infisical" {
  type = object({
    org_id       = string
    project_id   = string
    project_slug = string
    shared_env   = string
  })
}

variable "grafana" {
  type = object({
    stack_slug = string
    region     = string
  })
}

variable "planetscale" {
  type = any
}

variable "github" {
  type = object({
    owner                 = string
    owner_id              = string
    owner_is_organization = bool
    repo                  = string
    repo_id               = string
    settings = object({
      visibility      = string
      homepage_url    = string
      has_issues      = bool
      has_projects    = bool
      has_wiki        = bool
      has_discussions = bool
      allow_forking   = bool
    })
    environments = set(string)
  })
}

variable "global_imports" {
  type = object({
    infisical_environments = optional(map(string), {})
    github_repository      = optional(string)
    github_variables       = optional(list(string), [])
    grafana_stack          = optional(string)
    grafana_objects        = optional(bool, false)
  })
  default = {}
}

variable "state_passphrase" {
  type      = string
  sensitive = true
}

variable "infisical_token" {
  type      = string
  sensitive = true
}

# The fleet owns durable data shared across every environment.
variable "shared_data" {
  type = object({ account_id = string, bucket = string })
}

variable "alerting" {
  description = "Stack-wide alerting (stacks/bootstrap/alerting.tf). Routing stays off until the responder is configured."
  type = object({
    probes        = list(string)
    irm_responder = optional(string)
  })
}
