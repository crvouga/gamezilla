import {
  for_each = var.global_imports.shared_data ? toset([var.shared_data.bucket]) : toset([])
  to       = cloudflare_r2_bucket.shared_data
  id       = "${var.shared_data.account_id}/${each.value}/default"
}

data "github_actions_environment_variables" "shared_data" {
  name        = var.github.repo
  environment = local.shared_data_environment
}

import {
  for_each = toset([
    for variable in data.github_actions_environment_variables.shared_data.variables :
    variable.name if contains(local.shared_data_var_names, variable.name)
  ])
  to = github_actions_environment_variable.shared_data[each.key]
  id = "${var.github.repo}:${local.shared_data_environment}:${each.key}"
}
