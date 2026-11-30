# global.tfvars.json, then envs.tfvars.json (every env file)

variable "project" {
  type = string
}

variable "envs" {
  type        = any
  description = "Every env file by name, resolved (envs.tfvars.json, written by libs/infra-server-ts/scripts/tofu.ts). Unused here."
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

variable "planetscale" {
  type = any
}

variable "aws" {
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

variable "aws_access_key_id" {
  type        = string
  default     = ""
  sensitive   = true
  description = "AWS access key for the provider. A person's AWS login on the one bootstrap apply that creates the GitHub OIDC role. Not the R2 state key."
}

variable "aws_secret_access_key" {
  type        = string
  default     = ""
  sensitive   = true
  description = "AWS secret key paired with aws_access_key_id."
}

variable "aws_session_token" {
  type        = string
  default     = ""
  sensitive   = true
  description = "AWS session token when the access key is a temporary SSO credential."
}

# The fleet owns durable data shared across every environment.
variable "shared_data" {
  type = object({ account_id = string, bucket = string })
}
