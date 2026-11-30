terraform {
  required_providers {
    grafana = { source = "grafana/grafana" }
  }
}

variable "environment" {
  type = string
}

variable "production" {
  type        = bool
  description = "Whether this is a production environment: only production gets the rules that watch the team's evidence for silence."
}

variable "namespace" {
  type        = string
  description = "The technical namespace telemetry service names start with (`<namespace>-server`)."
}

variable "grafana_url" {
  type        = string
  description = "The Grafana instance (https://<stack>.grafana.net): alert links point into it."
}

# Grafana Cloud provisions these ids on every stack. The slug-qualified names
# (grafanacloud-<slug>-prom, grafanacloud-<slug>-logs) are a different field.
# Reading them with data.grafana_data_source needs the views provider, whose
# auth is the service account token this same apply creates. The Grafana
# provider then has no client and the first plan fails.
locals {
  metrics_uid = "grafanacloud-prom"
  logs_uid    = "grafanacloud-logs"
}

resource "grafana_folder" "this" {
  lifecycle {
    destroy = false
  }

  title = "Business observability — ${var.environment}"
  uid   = "business-observability-${var.environment}"
}

resource "grafana_dashboard" "this" {
  lifecycle {
    destroy = false
  }

  for_each = fileset(path.module, "dashboards/*.json.tftpl")
  folder   = grafana_folder.this.uid
  config_json = templatefile("${path.module}/${each.value}", {
    environment = var.environment
    namespace   = var.namespace
    metrics_uid = local.metrics_uid
    logs_uid    = local.logs_uid
  })
}

# What a restore of an archived instance looks for before adopting
# (stacks/foundation/observability-views.tf): known from code alone.
output "adoption_keys" {
  value = {
    folder_uid = "business-observability-${var.environment}"
    dashboard_uids = {
      for file in fileset(path.module, "dashboards/*.json.tftpl") :
      file => jsondecode(templatefile("${path.module}/${file}", {
        environment = var.environment
        namespace   = var.namespace
        metrics_uid = local.metrics_uid
        logs_uid    = local.logs_uid
      })).uid
    }
    rule_group_names = {
      for key, group in local.rule_groups : key => "${group.name}${local.group_suffix}"
    }
  }
}

# The hosted Grafana SLOs are retired: each cost 13 recording rules per
# environment, and the generated alert rules (alerts.tf) and the daily
# `health:objectives` judgement already alert on and judge every objective.
# Delete them rather than forget them, so they stop counting against the
# stack's rule cap; `grafana_slo` is deletable in policy/stateful.rego.
removed {
  from = grafana_slo.objectives
  lifecycle {
    destroy = true
  }
}
