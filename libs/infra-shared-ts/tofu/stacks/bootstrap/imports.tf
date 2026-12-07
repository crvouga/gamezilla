import {
  for_each = var.global_imports.github_repository == null ? toset([]) : toset([var.global_imports.github_repository])
  to       = module.repository.github_repository.this
  id       = each.value
}

removed {
  from = module.repository.github_branch_protection.main
  lifecycle {
    destroy = false
  }
}

import {
  to = module.repository.github_branch_default.main
  id = var.github.repo
}

import {
  to = module.repository.github_actions_repository_permissions.this
  id = var.github.repo
}

import {
  to = module.repository.github_workflow_repository_permissions.this
  id = var.github.repo
}

import {
  to = module.repository.github_repository_vulnerability_alerts.this
  id = var.github.repo
}

import {
  to = module.repository.github_repository_dependabot_security_updates.this
  id = var.github.repo
}

import {
  for_each = setsubtract(var.github.environments, toset(["mobile-production"]))
  to       = module.repository.github_repository_environment.this[each.value]
  id       = "${var.github.repo}:${each.value}"
}

import {
  to = module.repository.github_repository_environment_deployment_policy.main["production"]
  id = "${var.github.repo}:production:64748019"
}

import {
  to = module.repository.github_repository_environment_deployment_policy.main["mobile-internal"]
  id = "${var.github.repo}:mobile-internal:69660891"
}

import {
  to = module.repository.github_repository_ruleset.main
  id = "${var.github.repo}:27823518"
}

import {
  for_each = var.global_imports.grafana_stack == null ? toset([]) : toset([var.global_imports.grafana_stack])
  to       = module.trace_stack.grafana_cloud_stack.this
  id       = each.value
}

import {
  for_each = toset(var.global_imports.github_variables)
  to       = module.repository.github_actions_variable.this[each.value]
  id       = "${var.github.repo}:${each.value}"
}

data "github_issue_labels" "existing" {
  repository = var.github.repo
}

locals {
  labels_created_by_tofu = ["agent-generated", "allow-governance-change", "hotfix", "do-not-merge", "stale"]
  declared_label_names = [
    for label_file in fileset("${path.module}/../../modules/repository/labels", "*.json") :
    jsondecode(file("${path.module}/../../modules/repository/labels/${label_file}")).name
  ]
}

import {
  for_each = toset([
    for label in data.github_issue_labels.existing.labels : label.name
    if contains(local.declared_label_names, label.name) && !contains(local.labels_created_by_tofu, label.name)
  ])
  to = module.repository.github_issue_label.this[each.value]
  id = "${var.github.repo}:${each.value}"
}
