locals {
  kept_policy_names = var.imports.foundation.grafana_access_policies ? {
    write      = module.names.traces_write_policy
    read       = module.names.traces_read_policy
    management = "${module.names.traces_write_policy}-management"
  } : {}
  kept_policy_ids = {
    for key, found in data.grafana_cloud_access_policies.kept :
    key => [for policy in found.access_policies : policy.id if policy.name == local.kept_policy_names[key]]
  }
}

data "grafana_cloud_access_policies" "kept" {
  for_each      = local.kept_policy_names
  name_filter   = each.value
  region_filter = var.grafana.region
}

import {
  for_each = toset(try(local.kept_policy_ids["write"], []))
  to       = module.observability.grafana_cloud_access_policy.write
  id       = "${var.grafana.region}:${each.value}"
}

import {
  for_each = toset(try(local.kept_policy_ids["read"], []))
  to       = module.observability.grafana_cloud_access_policy.read
  id       = "${var.grafana.region}:${each.value}"
}

import {
  for_each = toset(try(local.kept_policy_ids["management"], []))
  to       = module.observability.grafana_cloud_access_policy.management
  id       = "${var.grafana.region}:${each.value}"
}
