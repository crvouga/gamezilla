# Adopting the stack-wide Grafana objects Grafana kept when OpenTofu forgot
# them (#1249 retired Grafana Cloud, #1284 dropped the forgets; both were
# reverted). Inert unless global.tfvars.json sets
# `global_imports.grafana_objects`; delete that entry once they are in state.
# The stack itself is adopted by imports.tf (`global_imports.grafana_stack`).
#
# Each lookup reads with a credential an earlier stage of the alerting apply
# put in state (`ALERTING_STAGES`, libs/infra-shared-ts/src/alerting-deployment.ts):
#   1. credentials: the access policies, by name, with the bootstrap
#      credential;
#   2. accounts and probes: the service accounts (alerting-management token)
#      and the Synthetic Monitoring checks (the installation's token);
#   3. routing: the IRM integrations (the provisioner account's token), the
#      contact point and the notification policy.
# A stage's `-target` leaves out the imports of what it does not plan, so no
# import waits on a credential its own plan creates.
#
# Nothing here recovers a token: Grafana never returns a token's secret
# again, so every policy and service-account token is minted anew under a
# name of its own (Grafana keeps the old one, still valid, under the old
# name). The Synthetic Monitoring installation cannot be imported either;
# installing it again on the stack hands back a new access token for the
# same tenant. The CI webhook was deleted, not forgotten (#1249), so it is
# created again.

locals {
  adopt_grafana = var.global_imports.grafana_objects
  kept_policy_names = local.adopt_grafana ? {
    synthetic_monitoring = "${var.project}-synthetic-monitoring"
    alerting_management  = "${var.project}-alerting-management"
  } : {}
  kept_policy_ids = {
    for key, found in data.grafana_cloud_access_policies.kept :
    key => [for policy in found.access_policies : policy.id if policy.name == local.kept_policy_names[key]]
  }
  kept_account_names = {
    alerting             = "${var.project}-alerting"
    alerting_provisioner = "${var.project}-alerting-provisioner"
  }
  kept_account_ids = {
    for key, name in local.kept_account_names : key => [
      for account in flatten([for response in data.http.kept_service_accounts : jsondecode(response.response_body).serviceAccounts]) :
      tostring(account.id) if account.name == name
    ]
  }
  # A check's key in modules/synthetic-monitoring is `<env>-<check>`; its job
  # is `<check>-<env>`.
  kept_check_ids = {
    for pair in setproduct(keys(local.envs), ["app-shell", "api-ready", "broker"]) :
    "${pair[0]}-${pair[1]}" => [
      for check in flatten([for response in data.http.kept_checks : jsondecode(response.response_body)]) :
      tostring(check.id) if check.job == "${pair[1]}-${pair[0]}"
    ]
  }
  adopt_routing = local.adopt_grafana && local.routing_ready
}

data "grafana_cloud_access_policies" "kept" {
  for_each      = local.kept_policy_names
  name_filter   = each.value
  region_filter = var.grafana.region
}

import {
  for_each = toset(try(local.kept_policy_ids["synthetic_monitoring"], []))
  to       = grafana_cloud_access_policy.synthetic_monitoring
  id       = "${var.grafana.region}:${each.value}"
}

import {
  for_each = toset(try(local.kept_policy_ids["alerting_management"], []))
  to       = grafana_cloud_access_policy.alerting_management
  id       = "${var.grafana.region}:${each.value}"
}

data "http" "kept_service_accounts" {
  count = local.adopt_routing ? 1 : 0
  url   = "https://grafana.com/api/instances/${var.grafana.stack_slug}/api/serviceaccounts/search?perpage=100&query=${urlencode("${var.project}-alerting")}"
  request_headers = {
    Accept        = "application/json"
    Authorization = "Bearer ${grafana_cloud_access_policy_token.alerting_management.token}"
  }
  lifecycle {
    postcondition {
      condition     = self.status_code == 200
      error_message = "Grafana Cloud service account search answered ${self.status_code}."
    }
  }
}

import {
  for_each = toset(local.adopt_routing ? local.kept_account_ids["alerting"] : [])
  to       = grafana_cloud_stack_service_account.alerting[0]
  id       = "${var.grafana.stack_slug}:${each.value}"
}

import {
  for_each = toset(local.adopt_routing ? local.kept_account_ids["alerting_provisioner"] : [])
  to       = grafana_cloud_stack_service_account.alerting_provisioner[0]
  id       = "${var.grafana.stack_slug}:${each.value}"
}

data "http" "kept_checks" {
  count = local.adopt_grafana ? 1 : 0
  url   = "${grafana_synthetic_monitoring_installation.this.stack_sm_api_url}/api/v1/check/list"
  request_headers = {
    Accept        = "application/json"
    Authorization = "Bearer ${grafana_synthetic_monitoring_installation.this.sm_access_token}"
  }
  lifecycle {
    postcondition {
      condition     = self.status_code == 200
      error_message = "Synthetic Monitoring check listing answered ${self.status_code}."
    }
  }
}

import {
  for_each = { for key, ids in local.kept_check_ids : key => one(ids) if local.adopt_grafana && length(ids) > 0 }
  to       = module.synthetic_monitoring.grafana_synthetic_monitoring_check.http[each.key]
  id       = each.value
}

data "http" "kept_integrations" {
  count = local.adopt_routing ? 1 : 0
  url   = "${local.irm_api_url}/api/v1/integrations/?perpage=100"
  request_headers = {
    Accept          = "application/json"
    Authorization   = grafana_cloud_stack_service_account_token.alerting_provisioner[0].key
    "X-Grafana-URL" = module.trace_stack.url
  }
  lifecycle {
    postcondition {
      condition     = self.status_code == 200
      error_message = "Grafana IRM integration listing answered ${self.status_code}."
    }
  }
}

locals {
  kept_integration_ids = {
    for key, name in { alerts = "${var.brand_name} alerts", ci = "${var.brand_name} CI" } : key => [
      for integration in local.adopt_routing ? jsondecode(data.http.kept_integrations[0].response_body).results : [] :
      integration.id if integration.name == name
    ]
  }
}

import {
  for_each = toset(local.adopt_routing ? local.kept_integration_ids["alerts"] : [])
  to       = module.alert_routing[0].grafana_oncall_integration.alerts
  id       = each.value
}

import {
  for_each = toset(local.adopt_routing ? local.kept_integration_ids["ci"] : [])
  to       = module.alert_routing[0].grafana_oncall_integration.ci
  id       = each.value
}

import {
  for_each = toset(local.adopt_routing ? ["Grafana IRM"] : [])
  to       = module.alert_routing[0].grafana_contact_point.irm
  id       = each.value
}

import {
  for_each = toset(local.adopt_routing ? ["policy"] : [])
  to       = module.alert_routing[0].grafana_notification_policy.this
  id       = each.value
}
