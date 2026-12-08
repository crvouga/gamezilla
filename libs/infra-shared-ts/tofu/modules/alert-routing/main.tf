terraform {
  required_providers {
    grafana = { source = "grafana/grafana" }
  }
}

variable "brand_name" {
  type        = string
  description = "The name people see in the integration."
}

variable "dispatch" {
  type = object({
    repository = string
    token      = string
  })
  default     = null
  description = "owner/name and a fine-grained token (Contents: write on that repository) for GitHub repository_dispatch. Null leaves the GitHub contact point and its policy out."
}

locals {
  alert_first = "{% if payload.get('alerts') %}{% set a = payload.alerts[0] %}{% else %}{% set a = {} %}{% endif %}{% if a.get('annotations') %}{% set ann = a.annotations %}{% else %}{% set ann = payload.get('commonAnnotations', {}) %}{% endif %}{% if a.get('labels') %}{% set lab = a.labels %}{% else %}{% set lab = payload.get('commonLabels', {}) %}{% endif %}"
  alert_title = "${local.alert_first}[{{ lab.get('environment', 'unknown') }}] {{ lab.get('alertname', payload.get('title', 'Alert')) }}{% if ann.get('slice') %} · {{ ann.slice }}{% endif %}"
  alert_message = join("\n", [
    "${local.alert_first}**{{ ann.get('summary', payload.get('message', '')) }}**",
    "status: {{ payload.get('status', a.get('status', '')) }} · firing: {{ payload.get('alerts', []) | length }}",
    "environment: {{ lab.get('environment', '') }} · capability: {{ lab.get('capability', '') }} · owner: {{ lab.get('owner', '') }} · severity: {{ lab.get('severity', '') }} · route: {{ lab.get('route', '') }}",
    "{% if lab.get('slo') %}objective: {{ lab.slo }} (tier {{ lab.get('tier', '') }}) · burn_rate: {{ ann.get('burn_rate', 'n/a') }} (fires at {{ ann.get('burn_threshold', 'n/a') }}) · budget_remaining: {{ ann.get('budget_remaining', 'n/a') }}{% endif %}{% if ann.get('covers') %}covers: {{ ann.covers }}{% endif %}{% if ann.get('slice') %} · slice: {{ ann.slice }}{% endif %}{{ '' }}",
    "runbook: {{ ann.get('runbook_url', '') }}",
    "dashboard: {{ ann.get('dashboard_url', a.get('dashboardURL', '')) }}",
    "error_logs: {{ ann.get('logs_url', '') }}",
    "failed_traces: {{ ann.get('traces_url', '') }}",
    "alert_rule: {{ a.get('generatorURL', '') }}",
    "silence: {{ a.get('silenceURL', '') }}",
    "started: {{ a.get('startsAt', '') }}",
    "",
    "next (copy and run):",
    "1. {{ ann.get('investigate_command', 'bun obs last --errors') }}",
    "2. Follow the runbook section above; it names the checks and fixes for this alert.",
  ])
  dispatch_payload = join("", [
    "{{- $alerts := coll.Slice -}}",
    "{{- range .Alerts -}}",
    "{{- $alerts = coll.Append (coll.Dict \"status\" .Status \"fingerprint\" .Fingerprint \"startsAt\" .StartsAt \"endsAt\" .EndsAt \"labels\" .Labels \"annotations\" .Annotations) $alerts -}}",
    "{{- end -}}",
    "{{- coll.Dict \"event_type\" \"grafana-alert\" \"client_payload\" (coll.Dict \"version\" 1 \"status\" .Status \"alerts\" $alerts) | data.ToJSON -}}",
  ])
  alert_link = "${local.alert_first}{{ ann.get('dashboard_url') or ann.get('runbook_url') or a.get('generatorURL', '') }}"
}

resource "grafana_oncall_integration" "alerts" {
  name = "${var.brand_name} alerts"
  type = "grafana_alerting"
  default_route {}

  templates {
    source_link = local.alert_link
    web {
      title   = local.alert_title
      message = local.alert_message
    }
  }
}

resource "grafana_contact_point" "irm" {
  name = "Grafana IRM"
  oncall {
    url = grafana_oncall_integration.alerts.link
  }
}

resource "grafana_contact_point" "github" {
  count = var.dispatch == null ? 0 : 1
  name  = "GitHub dispatch"

  webhook {
    url                       = "https://api.github.com/repos/${var.dispatch.repository}/dispatches"
    http_method               = "POST"
    authorization_scheme      = "Bearer"
    authorization_credentials = var.dispatch.token
    disable_resolve_message   = false
    max_alerts                = 10
    headers = {
      Accept                 = "application/vnd.github+json"
      "X-GitHub-Api-Version" = "2022-11-28"
    }
    payload {
      template = local.dispatch_payload
    }
  }
}

resource "grafana_notification_policy" "this" {
  contact_point = grafana_contact_point.irm.name
  group_by      = ["alertname", "environment"]

  dynamic "policy" {
    for_each = grafana_contact_point.github
    content {
      matcher {
        label = "route"
        match = "=~"
        value = "page|push"
      }
      contact_point   = policy.value.name
      continue        = true
      group_by        = ["environment", "slo", "alertname"]
      group_wait      = "0s"
      group_interval  = "1m"
      repeat_interval = "4h"
    }
  }

  policy {
    matcher {
      label = "route"
      match = "=~"
      value = "page|push"
    }
    contact_point   = grafana_contact_point.irm.name
    group_by        = ["environment", "route", "capability", "alertname"]
    group_wait      = "0s"
    group_interval  = "1m"
    repeat_interval = "4h"
  }
}
