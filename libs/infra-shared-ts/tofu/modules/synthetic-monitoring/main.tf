terraform {
  required_providers {
    grafana = { source = "grafana/grafana" }
  }
}

variable "environments" {
  description = "Each environment's env file (envs/<env>.tfvars.json), by name."
  type = map(object({
    hosts                = object({ web = string, api = string })
    synthetic_monitoring = optional(object({ every_seconds = number }), { every_seconds = 3600 })
  }))
}

variable "probes" {
  type        = list(string)
  description = "The public probes the checks run from; the first also checks the broker."
  validation {
    condition     = length(var.probes) > 0
    error_message = "Name at least one probe."
  }
}

variable "brand_name" {
  type        = string
  description = "The name people see: the app shell's own page carries it as its title."
}

data "grafana_synthetic_monitoring_probes" "public" {}

locals {
  broker_every_seconds  = 600
  longest_every_seconds = 3600
  probes                = length(var.probes)

  checks = merge([
    for env, file in var.environments : {
      "${env}-app-shell" = {
        env    = env
        job    = "app-shell-${env}"
        target = "https://${file.hosts.web}/"
        every  = min(file.synthetic_monitoring.every_seconds * local.probes, local.longest_every_seconds)
        probes = var.probes
        status = [200]
        body   = "<title>${var.brand_name}</title>"
        bust   = "sm-run"
      }
      "${env}-api-ready" = {
        env    = env
        job    = "api-ready-${env}"
        target = "https://${file.hosts.api}/api/health/ready"
        every  = min(file.synthetic_monitoring.every_seconds * local.probes, local.longest_every_seconds)
        probes = var.probes
        status = [200]
        body   = "\"status\":\"pass\""
        bust   = ""
      }
      "${env}-broker" = {
        env    = env
        job    = "broker-${env}"
        target = "https://${file.hosts.api}/api/pubsub"
        every  = max(file.synthetic_monitoring.every_seconds, local.broker_every_seconds)
        probes = [var.probes[0]]
        status = [401]
        body   = "\"error\":\"auth\""
        bust   = ""
      }
    }
  ]...)
}

resource "grafana_synthetic_monitoring_check" "http" {
  for_each = local.checks

  job       = each.value.job
  target    = each.value.target
  enabled   = true
  probes    = [for probe in each.value.probes : data.grafana_synthetic_monitoring_probes.public.probes[probe]]
  frequency = each.value.every * 1000
  timeout   = 10000
  labels = {
    deployment_environment_name = each.value.env
  }

  settings {
    http {
      method                          = "GET"
      ip_version                      = "V4"
      valid_status_codes              = each.value.status
      fail_if_body_not_matches_regexp = [each.value.body]
      fail_if_not_ssl                 = true
      cache_busting_query_param_name  = each.value.bust == "" ? null : each.value.bust
    }
  }
}
