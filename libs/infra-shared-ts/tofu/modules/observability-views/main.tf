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

removed {
  from = grafana_slo.objectives
  lifecycle {
    destroy = true
  }
}
