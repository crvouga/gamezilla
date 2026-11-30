# Grafana Synthetic Monitoring's checks of every environment, from outside.
# They feed specs/runtime/always-reachable.openslo.yaml (reachable, opens
# quickly, never hangs) and specs/spaces/spaces-and-live-updates.openslo.yaml
# (live updates can connect). The checks are the ones the indicator catalog
# names (libs/observability-server-ts/src/synthetic-monitoring.ts
# `PROBE_CHECKS`), and each runs under the job `<check>-<environment>`: a
# check's own labels reach every metric only on migrated tenants, the job
# always does.
#
# | check     | target                       | passes when                      |
# | --------- | ---------------------------- | -------------------------------- |
# | app-shell | https://<web>/               | 200 and the app's own page       |
# | api-ready | https://<api>/api/health/ready | 200 "pass": the API and its database answer |
# | broker    | https://<api>/api/pubsub     | the 401 the live-update socket gives a request with no session |
#
# The opening checks (app-shell, api-ready) run from every probe in `probes`,
# taking turns: an environment's `every_seconds` is how often the check runs
# from some probe, so each of two probes runs it every two minutes for a
# minute-by-minute environment. One place's network trouble then shows as one
# failing probe rather than the app being down, and the cost stays the same.
# The broker check runs from the first probe only.
#
# The free plan allows 100k API runs a month for the stack (a run is a minute
# of check time per probe). Production's app-shell and api-ready once a
# minute between both probes are 2 x 44.6k in a 31-day month; its broker
# every ten minutes 4.5k; every other environment's checks hourly from each
# probe about 3.7k: about 97k.
#
# Stateless: a check's results stay in the metrics backend if it is replaced.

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
  # The broker is checked every ten minutes at most: it is the most an
  # environment checked every minute can afford alongside its other checks.
  broker_every_seconds = 600
  # Synthetic Monitoring runs a check at most once an hour.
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
        # The app's own page, not an error page or a parked domain.
        body = "<title>${var.brand_name}</title>"
        # A fresh query string each run, so a cached copy at the edge cannot
        # hide a broken deployment behind it.
        bust = "sm-run"
      }
      "${env}-api-ready" = {
        env    = env
        job    = "api-ready-${env}"
        target = "https://${file.hosts.api}/api/health/ready"
        every  = min(file.synthetic_monitoring.every_seconds * local.probes, local.longest_every_seconds)
        probes = var.probes
        status = [200]
        # Readiness reads the database (libs/app-root-server-ts/src/health-route.ts).
        body = "\"status\":\"pass\""
        bust = ""
      }
      "${env}-broker" = {
        env    = env
        job    = "broker-${env}"
        target = "https://${file.hosts.api}/api/pubsub"
        every  = max(file.synthetic_monitoring.every_seconds, local.broker_every_seconds)
        probes = [var.probes[0]]
        # Live updates pass through the Worker's pub/sub hub. A request with no
        # session is answered 401 by its gateway, which asks every app that
        # starts to connect who it is: the hostname, TLS, the Worker and the
        # route are up. The job keeps its name: the live-updates objective
        # reads it.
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
  # Long enough to measure a slow answer (the latency objectives' 2.5 s),
  # short enough to fail a hung one.
  timeout = 10000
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
