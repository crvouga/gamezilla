# The subset of the environment file the restore drill reads. The env file is
# shared with the foundation stack, so every other key is declared too
# (OpenTofu warns on an undeclared variable in a -var-file) but unused here.

# ---- the drill ---------------------------------------------------------------

variable "copy" {
  type        = bool
  default     = false
  description = "Whether the copy exists: the drill's restore step sets it (TF_VAR_copy=true), its removal step applies with it off."
}

# ---- global.tfvars.json (same for every environment) ----------------------

variable "project" {
  type = string
}

variable "brand_name" {
  type        = string
  description = "Read by the bootstrap stack (stacks/bootstrap/alerting.tf)."
}

variable "state" {
  type = object({
    account_id = string
    bucket     = string
  })
}

variable "infisical" {
  type = any
}

variable "planetscale" {
  type = object({
    organization = string
    region       = string
  })
  description = "PlanetScale organization slug and the region production's database lives in."
}

variable "aws" {
  type = any
}

variable "github" {
  type = any
}

variable "global_imports" {
  type    = any
  default = {}
}

# ---- envs/<env>.tfvars.json ---------------------------------------------------

variable "env" {
  type = string
}

variable "display_name" {
  type = string
}

variable "suffix" {
  type = string
}

variable "worker" {
  type = object({
    name                = string
    transfer_rooms_from = optional(string)
    room_namespace_resolution = optional(object({
      source_id = string
      target_id = string
    }))
    retire            = optional(list(string), [])
    admin_account_ids = optional(list(string), [])
  })
}

variable "secrets" {
  type    = any
  default = {}
}

variable "protection" {
  type = string
}

variable "cloudflare" {
  type = object({
    account_id = string
    zone_name  = string
  })
}

variable "hosts" {
  type = object({
    apex   = string
    web    = string
    api    = string
    broker = string
    # The OAuth callback host registered with Google (production only).
    auth = optional(string)
  })
}

variable "billing" {
  type        = any
  description = "Read by TypeScript only: rendered into the API Worker (BILLING_PROVIDER)."
}

variable "grafana" {
  type = any
}

variable "imports" {
  type = object({
    foundation = optional(any)
    edge = optional(object({
      custom_domains = optional(map(string), {})
    }), {})
  })
  default = {}
}

variable "state_passphrase" {
  type      = string
  sensitive = true
}


# The fleet owns durable data shared across every environment.
variable "shared_data" {
  type = object({ account_id = string, bucket = string })
}

variable "alerting" {
  type        = any
  description = "Read by the bootstrap stack (stacks/bootstrap/alerting.tf)."
}

variable "synthetic_monitoring" {
  type        = any
  description = "Read by the bootstrap stack from every env file (modules/synthetic-monitoring)."
}

